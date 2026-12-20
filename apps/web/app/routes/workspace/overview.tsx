import { Badge, StatusBadge } from "../../components/ui/badge";
import { Card, CardHeader } from "../../components/ui/card";
import { api, expectData } from "../../lib/api";
import {
  countryName,
  roleLabel,
  shortDate,
  statusLabel,
} from "../../lib/format";

import { EmptyState } from "../../components/ui/empty-state";
import { Link } from "react-router";
import { PageHeader } from "../../components/ui/page-header";
import type { Route } from "./+types/overview";
import { workspaceViews } from "../../lib/workspace";

const OVERVIEW_ELECTIONS = 10;

export const meta: Route.MetaFunction = () => [
  { title: "Overview · Toneflix Ballot" },
];

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { workspace } = await workspaceViews.load(params.workspace);
  const [elections, roles] = await Promise.all([
    api
      .GET("/workspaces/{workspace}/elections", {
        params: {
          path: { workspace: workspace.id },
          query: { limit: OVERVIEW_ELECTIONS },
        },
      })
      .then(expectData),
    api
      .GET("/me/roles", { params: { query: { workspace: workspace.id } } })
      .then(expectData),
  ]);

  return { workspace, elections: elections.items, roles: roles.items };
}

export default function Overview({ loaderData }: Route.ComponentProps) {
  const { workspace, elections, roles } = loaderData;
  const featured = elections[0];

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <span>Workspace · {countryName(workspace.country)}</span>
            {workspace.sample && <Badge tone="warn">Sample data</Badge>}
          </>
        }
        title={workspace.name}
      />

      {featured ? (
        <section className="mb-6 rounded-2xl bg-graphite-950 p-6 text-white shadow-card">
          <StatusBadge
            status={featured.status}
            label={statusLabel(featured.status)}
          />
          <h2 className="mt-3 text-xl font-semibold tracking-tight">
            <Link
              to={`/w/${workspace.slug}/elections/${featured.id}/results`}
              className="hover:underline"
            >
              {featured.title}
            </Link>
          </h2>
          <p className="mt-1 text-[13px] text-graphite-400">
            {featured.opens_at
              ? `Voting opens ${shortDate(featured.opens_at)} · closes ${shortDate(featured.closes_at)}`
              : "Voting dates not set"}
          </p>
        </section>
      ) : (
        <div className="mb-6">
          <EmptyState title="No elections yet">
            Elections created in this workspace appear here.
          </EmptyState>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card className="overflow-hidden">
          <CardHeader title="Elections" />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[440px] text-left text-[13px]">
              <thead className="text-[11px] text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Election</th>
                  <th className="px-5 py-2.5 font-medium">Status</th>
                  <th className="px-5 py-2.5 font-medium">Opens</th>
                </tr>
              </thead>
              <tbody>
                {elections.map((election) => (
                  <tr key={election.id} className="border-t border-canvas">
                    <td className="px-5 py-3.5 font-medium">
                      <Link
                        to={`/w/${workspace.slug}/elections/${election.id}/results`}
                        className="hover:underline"
                      >
                        {election.title}
                      </Link>
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge
                        status={election.status}
                        label={statusLabel(election.status)}
                      />
                    </td>
                    <td className="px-5 py-3.5 text-muted">
                      {shortDate(election.opens_at)}
                    </td>
                  </tr>
                ))}
                {elections.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-5 py-6 text-muted">
                      Nothing to show yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader title="Your access" />
          <ul className="px-5 pb-5">
            {roles.map((grant) => (
              <li
                key={grant.id}
                className="flex items-center justify-between gap-3 py-2 text-[13px]"
              >
                <span className="font-medium">{roleLabel(grant.role)}</span>
                <span className="truncate text-muted">{grant.scope_name}</span>
              </li>
            ))}
            {roles.length === 0 && (
              <li className="py-2 text-[13px] text-muted">
                You have system-wide access to this workspace.
              </li>
            )}
          </ul>
        </Card>
      </div>
    </>
  );
}
