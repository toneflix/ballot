import { Badge, StatusBadge } from "../../components/ui/badge";
import { Card, CardHeader } from "../../components/ui/card";
import { Form, Link, useNavigation } from "react-router";
import { dateTime, shortHash, statusLabel } from "../../lib/format";

import { Button } from "../../components/ui/button";
import { EmptyState } from "../../components/ui/empty-state";
import { Notice } from "../../components/ui/auth-card";
import { OfficeTallies } from "../results/tallies";
import { PageHeader } from "../../components/ui/page-header";
import type { Route } from "./+types/election-results";
import { api } from "../../lib/api";
import { workspaceViews } from "../../lib/workspace";

export const meta: Route.MetaFunction = () => [
  { title: "Results · Toneflix Ballot" },
];

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { workspace } = await workspaceViews.load(params.workspace);
  const path = { election: params.election };
  const [overview, tallies, signatures, access] = await Promise.all([
    api.GET("/public/elections/{election}/overview", { params: { path } }),
    api.GET("/elections/{election}/tallies", { params: { path } }),
    api.GET("/elections/{election}/result-signatures", { params: { path } }),
    api.GET("/elections/{election}/result-permissions", { params: { path } }),
  ]);

  return {
    workspace,
    overview: overview.data ?? null,
    tallies: tallies.data ?? null,
    signatures: signatures.data?.items ?? [],
    permissions: access.data?.permissions ?? [],
  };
}

export async function clientAction({
  params,
  request,
}: Route.ClientActionArgs) {
  const form = await request.formData();
  const path = { election: params.election };

  const result =
    form.get("intent") === "close"
      ? await api.POST("/elections/{election}/close", { params: { path } })
      : await api.POST("/elections/{election}/result-signatures", {
          params: { path },
          body: { ballot_root: String(form.get("ballot_root") ?? "") },
        });

  return { error: result.error?.error.message ?? null };
}

export default function ElectionResults({
  loaderData,
  actionData,
  params,
}: Route.ComponentProps) {
  const { overview, tallies, signatures, permissions } = loaderData;
  const busy = useNavigation().state !== "idle";

  if (!overview) {
    return (
      <>
        <PageHeader eyebrow="Elections" title="Results" />
        <EmptyState title="Results start with voting">
          Turnout, tallies and signed commitments appear here once the election
          moves past draft.
        </EmptyState>
      </>
    );
  }

  const { election } = overview;
  const final = tallies?.latest?.commitment.is_final ? tallies.latest : null;
  const canClose = permissions.includes("open_close_election");
  const isUmpire = permissions.includes("sign_result");

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <StatusBadge
              status={election.status}
              label={statusLabel(election.status)}
            />
            {election.sample && <Badge tone="warn">Sample data</Badge>}
          </>
        }
        title={election.title}
        actions={
          <Link
            to={`/results/${params.election}`}
            className="inline-flex h-10 items-center rounded-xl bg-white px-4 text-sm font-semibold shadow-card hover:bg-canvas"
          >
            Public results page ↗
          </Link>
        }
      />
      {actionData?.error && <Notice tone="warn">{actionData.error}</Notice>}

      <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          {tallies?.definition && tallies.tallies ? (
            <OfficeTallies
              definition={tallies.definition}
              tallies={tallies.tallies}
            />
          ) : (
            <EmptyState title="Tallies are for officials">
              Your role sees turnout only. Election managers, umpires and
              observers see tallies while voting runs.
            </EmptyState>
          )}
        </div>

        <aside className="space-y-6">
          <Card>
            <CardHeader title="Turnout" />
            <div className="px-5 pb-5">
              <p className="text-3xl font-semibold tracking-tight">
                {overview.ballot_count.toLocaleString()}
              </p>
              <p className="text-[13px] text-muted">
                {overview.eligible
                  ? `of ${overview.eligible.toLocaleString()} listed voters`
                  : "ballots cast"}
              </p>
            </div>
          </Card>

          {election.status === "open" && canClose && (
            <Card className="p-5">
              <h2 className="text-sm font-semibold">Close voting now</h2>
              <p className="mt-1 text-[13px] text-muted">
                Voting closes on its own at the scheduled time. Closing early
                seals the ballot box, recounts every ballot and signs the final
                commitment. It cannot be undone.
              </p>
              <Form method="post" className="mt-4">
                <Button name="intent" value="close" disabled={busy}>
                  Close voting
                </Button>
              </Form>
            </Card>
          )}

          <Card className="p-5">
            <h2 className="text-sm font-semibold">Umpire sign-off</h2>
            {final ? (
              <>
                <p className="mt-1 text-[13px] text-muted">
                  Two umpires sign the final count before it shows as official.
                  Compare this root with the one on the public ballot log before
                  signing.
                </p>
                <p
                  className="mt-3 rounded-xl bg-canvas px-3 py-2.5 font-mono text-[12px]"
                  title={final.commitment.ballot_root ?? ""}
                >
                  Root {shortHash(final.commitment.ballot_root ?? "")} ·{" "}
                  {final.commitment.ballot_count} ballots
                </p>
                <ul className="mt-3 space-y-1.5 text-[13px]">
                  {signatures.map((signature) => (
                    <li
                      key={signature.user_id}
                      className="flex justify-between gap-2"
                    >
                      <span className="font-medium">{signature.name}</span>
                      <span className="text-muted">
                        {dateTime(signature.signed_at)}
                      </span>
                    </li>
                  ))}
                  {signatures.length === 0 && (
                    <li className="text-muted">No signatures yet.</li>
                  )}
                </ul>
                {isUmpire && election.status !== "published" && (
                  <Form method="post" className="mt-4">
                    <input
                      type="hidden"
                      name="ballot_root"
                      value={final.commitment.ballot_root ?? ""}
                    />
                    <Button name="intent" value="sign" disabled={busy}>
                      Sign the final count
                    </Button>
                  </Form>
                )}
              </>
            ) : (
              <p className="mt-1 text-[13px] text-muted">
                Opens when voting closes and the final commitment is signed.
                {isUmpire ? " You sign as an umpire." : " Only umpires sign."}
              </p>
            )}
          </Card>
        </aside>
      </div>
    </>
  );
}
