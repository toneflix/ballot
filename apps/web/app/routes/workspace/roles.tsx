import { Card, CardHeader } from "../../components/ui/card";
import {
  Field,
  FormMessage,
  Select,
  TextInput,
} from "../../components/ui/form";
import { Form, Link, useNavigation } from "react-router";
import { api, expectData } from "../../lib/api";

import { Button } from "../../components/ui/button";
import { ELECTION_ROLES } from "../../lib/election";
import { PageHeader } from "../../components/ui/page-header";
import { RoleList } from "../../components/ui/role-list";
import type { Route } from "./+types/roles";
import { roleAction } from "../../lib/roles";
import { roleLabel } from "../../lib/format";
import { workspaceViews } from "../../lib/workspace";

const PAGE_SIZE = 50;
const ELECTION_CHOICES = 50;

export const meta: Route.MetaFunction = () => [
  { title: "Roles · Toneflix Ballot" },
];

export async function clientLoader({
  params,
  request,
}: Route.ClientLoaderArgs) {
  const view = await workspaceViews.load(params.workspace);
  const path = { workspace: view.workspace.id };
  const cursor = new URL(request.url).searchParams.get("cursor") ?? undefined;
  const [roles, elections] = await Promise.all([
    api
      .GET("/workspaces/{workspace}/roles", {
        params: { path, query: { limit: PAGE_SIZE, cursor } },
      })
      .then(expectData),
    api
      .GET("/workspaces/{workspace}/elections", {
        params: { path, query: { limit: ELECTION_CHOICES } },
      })
      .then(expectData),
  ]);

  return { view, roles, elections: elections.items };
}

export async function clientAction({
  params,
  request,
}: Route.ClientActionArgs) {
  return roleAction(params.workspace, await request.formData());
}

export default function Roles({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { view, roles, elections } = loaderData;
  const busy = useNavigation().state === "submitting";
  const canOwners = view.permissions.includes("assign_workspace_owner");
  const canAssign = view.permissions.includes("assign_workspace_roles");
  const workspaceRoles = ["owner", "admin", "registrar"].filter(
    (role) => role !== "owner" || canOwners,
  );

  return (
    <>
      <PageHeader eyebrow={view.workspace.name} title="Roles" />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <RoleList
            assignments={roles.items}
            showScope
            canRemove={(assignment) =>
              assignment.role === "owner" ? canOwners : canAssign
            }
          />
          {roles.next_cursor && (
            <div className="mt-3 text-right text-[13px]">
              <Link
                to={`?cursor=${roles.next_cursor}`}
                className="font-medium text-accent-strong"
              >
                Next page
              </Link>
            </div>
          )}
        </div>

        {canAssign && (
          <Card>
            <CardHeader title="Assign a role" />
            <Form method="post" className="flex flex-col gap-4 px-5 pb-5">
              <Field label="Email">
                <TextInput
                  name="email"
                  type="email"
                  required
                  placeholder="name@example.com"
                />
              </Field>
              <Field
                label="Name"
                hint="Needed only if they have never signed in."
              >
                <TextInput name="name" maxLength={120} />
              </Field>
              <Field label="Role">
                <Select name="role" defaultValue="admin">
                  <optgroup label="Whole workspace">
                    {workspaceRoles.map((role) => (
                      <option key={role} value={role}>
                        {roleLabel(role)}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="One election">
                    {ELECTION_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {roleLabel(role)}
                      </option>
                    ))}
                  </optgroup>
                </Select>
              </Field>
              <Field label="Election" hint="For election roles only.">
                <Select name="election_id" defaultValue="">
                  <option value="">Choose an election</option>
                  {elections.map((election) => (
                    <option key={election.id} value={election.id}>
                      {election.title}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button type="submit" disabled={busy}>
                Assign
              </Button>
              {actionData && "error" in actionData && (
                <FormMessage>{actionData.error}</FormMessage>
              )}
              {actionData && "ok" in actionData && (
                <FormMessage tone="ok">{actionData.ok}</FormMessage>
              )}
            </Form>
          </Card>
        )}
      </div>
    </>
  );
}
