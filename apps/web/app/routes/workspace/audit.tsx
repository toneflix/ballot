import { Card, CardHeader } from "../../components/ui/card";
import { api, expectData } from "../../lib/api";
import { dateTime, shortHash } from "../../lib/format";
import { useEffect, useRef, useState } from "react";

import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { PageHeader } from "../../components/ui/page-header";
import type { Route } from "./+types/audit";
import type { Schemas } from "@ballot/api-client";
import { actionLabel } from "../../lib/audit";
import { useSearchParams } from "react-router";
import { workspaceViews } from "../../lib/workspace";

const PAGE_SIZE = 50;
const FILTER_ELECTIONS = 100;

export const meta: Route.MetaFunction = () => [
  { title: "Audit log · Toneflix Ballot" },
];

export async function clientLoader({
  params,
  request,
}: Route.ClientLoaderArgs) {
  const { workspace } = await workspaceViews.load(params.workspace);
  const search = new URL(request.url).searchParams;
  const target = search.get("election") ?? undefined;
  const cursor = search.get("cursor") ?? undefined;

  const [events, elections] = await Promise.all([
    api
      .GET("/workspaces/{workspace}/audit-events", {
        params: {
          path: { workspace: workspace.id },
          query: { limit: PAGE_SIZE, cursor, target },
        },
      })
      .then(expectData),
    api
      .GET("/workspaces/{workspace}/elections", {
        params: {
          path: { workspace: workspace.id },
          query: { limit: FILTER_ELECTIONS },
        },
      })
      .then(expectData),
  ]);

  return { workspace, events, elections: elections.items, target };
}

type ChainState =
  | { kind: "idle" }
  | { kind: "running"; checked: number }
  | { kind: "intact"; checked: number }
  | { kind: "broken"; checked: number; seq: number }
  | { kind: "failed" };

/** Walks the hash chain slice by slice through the API and reports where, if anywhere, it breaks. */
function ChainCheck({ workspaceId }: { workspaceId: string }) {
  const [state, setState] = useState<ChainState>({ kind: "idle" });
  const active = useRef(true);

  useEffect(() => {
    active.current = true;

    return () => {
      active.current = false;
    };
  }, []);

  async function walk(): Promise<ChainState> {
    let after: number | null = 0;
    let checked = 0;

    while (after !== null) {
      const { data }: { data?: Schemas["AuditChainCheck"] } = await api.GET(
        "/workspaces/{workspace}/audit-chain",
        {
          params: { path: { workspace: workspaceId }, query: { after } },
        },
      );
      if (!data) {
        return { kind: "failed" };
      }

      checked += data.checked;
      if (data.broken_at !== null) {
        return { kind: "broken", checked, seq: data.broken_at };
      }
      if (!active.current) {
        return { kind: "idle" };
      }

      after = data.next_after;
      setState({ kind: "running", checked });
    }

    return { kind: "intact", checked };
  }

  async function run() {
    setState({ kind: "running", checked: 0 });

    const result = await walk().catch((): ChainState => ({ kind: "failed" }));
    if (active.current) {
      setState(result);
    }
  }

  return (
    <Card className="mb-6 flex flex-wrap items-center justify-between gap-4 p-5">
      <div>
        <h2 className="text-sm font-semibold">Tamper check</h2>
        <p className="mt-1 text-[13px] text-muted">
          {state.kind === "idle" &&
            "Each event carries a hash of the one before it. Recompute every hash to check none was changed."}
          {state.kind === "running" &&
            `Checking… ${state.checked.toLocaleString()} events so far.`}
          {state.kind === "intact" &&
            `All ${state.checked.toLocaleString()} events in the system log check out, up to the newest one.`}
          {state.kind === "broken" &&
            `The chain breaks at event #${state.seq}. Report this to the system admin.`}
          {state.kind === "failed" && "The check could not finish. Try again."}
        </p>
      </div>
      <div className="flex items-center gap-3">
        {state.kind === "intact" && (
          <Badge tone="accent" dot>
            Intact
          </Badge>
        )}
        {state.kind === "broken" && (
          <Badge tone="warn" dot>
            Broken
          </Badge>
        )}
        <Button
          variant="secondary"
          onClick={run}
          disabled={state.kind === "running"}
        >
          {state.kind === "running" ? "Checking…" : "Verify chain"}
        </Button>
      </div>
    </Card>
  );
}

function targetName(
  event: Schemas["AuditEvent"],
  elections: Schemas["ElectionSummary"][],
): string {
  const election =
    event.target_type === "election" &&
    elections.find((item) => item.id === event.target_id);

  return election ? election.title : event.target_type.replace(/_/g, " ");
}

export default function AuditLog({ loaderData }: Route.ComponentProps) {
  const { workspace, events, elections, target } = loaderData;
  const [, setSearch] = useSearchParams();

  return (
    <>
      <PageHeader
        eyebrow="Workspace and election actions, hash-chained"
        title="Audit log"
      />
      <ChainCheck key={workspace.id} workspaceId={workspace.id} />

      <Card className="overflow-hidden">
        <CardHeader
          title="Events"
          action={
            <select
              aria-label="Filter by election"
              value={target ?? ""}
              onChange={(event) =>
                setSearch(
                  event.target.value ? { election: event.target.value } : {},
                )
              }
              className="h-9 rounded-lg bg-canvas px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <option value="">All events</option>
              {target &&
                !elections.some((election) => election.id === target) && (
                  <option value={target}>Selected election</option>
                )}
              {elections.map((election) => (
                <option key={election.id} value={election.id}>
                  {election.title}
                </option>
              ))}
            </select>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[13px]">
            <thead className="text-[11px] text-muted">
              <tr>
                <th className="px-5 py-2.5 font-medium">#</th>
                <th className="px-5 py-2.5 font-medium">When</th>
                <th className="px-5 py-2.5 font-medium">Who</th>
                <th className="px-5 py-2.5 font-medium">What</th>
                <th className="px-5 py-2.5 font-medium">About</th>
                <th className="px-5 py-2.5 font-medium">Hash</th>
              </tr>
            </thead>
            <tbody>
              {events.items.map((event) => (
                <tr key={event.id} className="border-t border-canvas">
                  <td className="px-5 py-3 font-mono text-[12px] text-muted">
                    {event.seq}
                  </td>
                  <td className="px-5 py-3 whitespace-nowrap text-muted">
                    {dateTime(event.occurred_at)}
                  </td>
                  <td className="px-5 py-3">{event.actor_name ?? "System"}</td>
                  <td className="px-5 py-3 font-medium">
                    {actionLabel(event.action)}
                  </td>
                  <td className="px-5 py-3 text-muted capitalize">
                    {targetName(event, elections)}
                  </td>
                  <td
                    className="px-5 py-3 font-mono text-[12px] text-muted"
                    title={event.hash}
                  >
                    {shortHash(event.hash)}
                  </td>
                </tr>
              ))}
              {events.items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-muted">
                    No events recorded for this workspace yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {events.next_cursor && (
          <div className="border-t border-canvas px-5 py-3">
            <button
              type="button"
              onClick={() =>
                setSearch((search) => {
                  search.set("cursor", events.next_cursor ?? "");
                  return search;
                })
              }
              className="text-[13px] font-medium text-accent-strong hover:underline"
            >
              Older events →
            </button>
          </div>
        )}
      </Card>
    </>
  );
}
