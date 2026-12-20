import type { ApiClient } from "@ballot/api-client";
import { useState } from "react";
import {
  type ClientLoaderFunctionArgs,
  useLoaderData,
  useOutletContext,
  useSearchParams,
} from "react-router";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { EmptyState } from "../../components/ui/empty-state";
import { api } from "../../lib/api";
import { shortHash } from "../../lib/format";
import {
  CHECKS,
  type CheckName,
  type CheckState,
  ResultVerifier,
} from "../../lib/result-verifier";
import type { ResultsContext } from "./layout";

const PAGE_SIZE = 50;

/** Shared by the browser loader and, in SSR builds, the server loader. */
export async function load(
  client: ApiClient,
  electionId: string,
  request: Request,
) {
  const cursor = new URL(request.url).searchParams.get("cursor") ?? undefined;
  const { data } = await client.GET("/public/elections/{election}/ballots", {
    params: {
      path: { election: electionId },
      query: { limit: PAGE_SIZE, cursor },
    },
  });

  return { page: data ?? null };
}

/** Typed by hand: SSR builds route through the .ssr.tsx wrapper, so no generated route types exist for this file there. */
export const clientLoader = ({ params, request }: ClientLoaderFunctionArgs) =>
  load(api, params.election ?? "", request);

const MARKS: Record<CheckState, string> = {
  waiting: "○",
  running: "…",
  passed: "✓",
  failed: "✕",
};

/** Recounts and rehashes the whole election in the browser with the shared Rust code. */
function VerifyPanel({
  electionId,
  publicKey,
}: {
  electionId: string;
  publicKey: string;
}) {
  const [states, setStates] = useState<Partial<Record<CheckName, CheckState>>>(
    {},
  );
  const [outcome, setOutcome] = useState<
    "idle" | "running" | "passed" | "failed"
  >("idle");

  async function run() {
    setStates({});
    setOutcome("running");

    const verifier = new ResultVerifier(electionId, publicKey, (name, state) =>
      setStates((current) => ({ ...current, [name]: state })),
    );
    const passed = await verifier.run().catch(() => false);
    setOutcome(passed ? "passed" : "failed");
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Verify the result yourself</h2>
          <p className="mt-1 max-w-xl text-[13px] text-muted">
            Downloads every ballot, receipt and commitment and rechecks them on
            this device, with the same code the server uses. Nothing is sent
            back.
          </p>
        </div>
        <Button onClick={run} disabled={outcome === "running"}>
          {outcome === "running" ? "Checking…" : "Verify in my browser"}
        </Button>
      </div>
      {outcome !== "idle" && (
        <ul className="mt-4 space-y-1.5 text-[13px]">
          {CHECKS.map((check) => {
            const state = states[check.name] ?? "waiting";

            return (
              <li
                key={check.name}
                className={`flex gap-2.5 ${state === "failed" ? "text-warn-fg" : state === "passed" ? "" : "text-muted"}`}
              >
                <span className="w-4 text-center font-semibold">
                  {MARKS[state]}
                </span>
                {check.label}
              </li>
            );
          })}
        </ul>
      )}
      {outcome === "passed" && (
        <p className="mt-3">
          <Badge tone="accent" dot>
            Everything checks out
          </Badge>
        </p>
      )}
    </Card>
  );
}

export default function BallotLog() {
  const loaderData = useLoaderData<typeof clientLoader>();
  const { overview, results } = useOutletContext<ResultsContext>();
  const [, setSearch] = useSearchParams();
  const { page } = loaderData;

  if (!page) {
    return (
      <EmptyState title="The ballot log is published at close">
        Once voting closes, every ballot appears here with its hash, without
        anything about who cast it.
      </EmptyState>
    );
  }

  const names = new Map(
    (results.definition?.offices ?? []).flatMap((office) =>
      office.candidates.map(
        (candidate) => [candidate.id, candidate.name] as const,
      ),
    ),
  );
  const offices = [...(results.definition?.offices ?? [])].sort(
    (a, b) => a.position - b.position,
  );

  return (
    <div className="space-y-4">
      <VerifyPanel
        electionId={overview.election.id}
        publicKey={overview.public_key}
      />
      <Card className="overflow-hidden">
        <header className="px-5 pt-5 pb-3">
          <h2 className="text-sm font-semibold">Toneflix Ballot log</h2>
          <p className="mt-1 text-[13px] text-muted">
            In random id order. No ballot carries a voter, a time or a receipt.
          </p>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-160 text-left text-[13px]">
            <thead className="text-[11px] text-muted">
              <tr>
                <th className="px-5 py-2.5 font-medium">Toneflix Ballot</th>
                {offices.map((office) => (
                  <th key={office.id} className="px-5 py-2.5 font-medium">
                    {office.title}
                  </th>
                ))}
                <th className="px-5 py-2.5 font-medium">Leaf hash</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((ballot) => (
                <tr key={ballot.id} className="border-t border-canvas">
                  <td className="px-5 py-3 font-mono text-[12px] text-muted">
                    {ballot.id.slice(0, 8)}
                  </td>
                  {offices.map((office) => {
                    const choice = ballot.choices.find(
                      (item) => item.office_id === office.id,
                    );

                    return (
                      <td key={office.id} className="px-5 py-3">
                        {choice?.candidate_id ? (
                          (names.get(choice.candidate_id) ??
                          choice.candidate_id)
                        ) : (
                          <span className="text-muted">Abstained</span>
                        )}
                      </td>
                    );
                  })}
                  <td
                    className="px-5 py-3 font-mono text-[12px] text-muted"
                    title={ballot.leaf_hash}
                  >
                    {shortHash(ballot.leaf_hash)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {page.next_cursor && (
          <div className="border-t border-canvas px-5 py-3">
            <button
              type="button"
              onClick={() => setSearch({ cursor: page.next_cursor ?? "" })}
              className="text-[13px] font-medium text-accent-strong hover:underline"
            >
              More ballots →
            </button>
          </div>
        )}
      </Card>
    </div>
  );
}
