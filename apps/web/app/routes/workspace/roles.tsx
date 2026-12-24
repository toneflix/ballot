import { Link } from 'react-router';
import { AssignAccessCard } from '../../components/access/assign-access-card';
import { Field, Select } from '../../components/ui/form';
import { PageHeader } from '../../components/ui/page-header';
import { RoleList } from '../../components/ui/role-list';
import { Tabs } from '../../components/ui/tabs';
import { assignerPermission } from '../../lib/access';
import { api, expectData } from '../../lib/api';
import { loadAccessChoices, roleAction } from '../../lib/roles';
import { workspaceViews } from '../../lib/workspace';
import type { Route } from './+types/roles';

const PAGE_SIZE = 50;
const ELECTION_CHOICES = 50;

export const meta: Route.MetaFunction = () => [{ title: 'Roles · Toneflix Ballot' }];

/** The people and custom role screens, side by side. */
export const roleTabs = (workspace: string) => [
  { label: 'People', to: `/w/${workspace}/roles`, end: true },
  { label: 'Roles and permissions', to: `/w/${workspace}/roles/custom` },
];

export async function clientLoader({ params, request }: Route.ClientLoaderArgs) {
  const view = await workspaceViews.load(params.workspace);
  const path = { workspace: view.workspace.id };
  const cursor = new URL(request.url).searchParams.get('cursor') ?? undefined;
  const [roles, elections, choices] = await Promise.all([
    api
      .GET('/workspaces/{workspace}/roles', {
        params: { path, query: { limit: PAGE_SIZE, cursor } },
      })
      .then(expectData),
    api
      .GET('/workspaces/{workspace}/elections', {
        params: { path, query: { limit: ELECTION_CHOICES } },
      })
      .then(expectData),
    loadAccessChoices(view.workspace.id),
  ]);

  return { view, roles, elections: elections.items, ...choices };
}

export async function clientAction({ params, request }: Route.ClientActionArgs) {
  return roleAction(params.workspace, await request.formData());
}

export default function Roles({ loaderData, actionData }: Route.ComponentProps) {
  const { view, roles, elections, catalog, customRoles } = loaderData;
  const canAssign = view.permissions.includes('assign_workspace_roles');

  return (
    <>
      <PageHeader eyebrow={view.workspace.name} title="Roles" />
      <Tabs items={roleTabs(view.workspace.slug)} />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <RoleList
            assignments={roles.items}
            showScope
            canRemove={(assignment) =>
              assignment.scope_type === 'election'
                ? canAssign
                : view.permissions.includes(assignerPermission(assignment))
            }
          />
          {roles.next_cursor && (
            <div className="mt-3 text-right text-[13px]">
              <Link to={`?cursor=${roles.next_cursor}`} className="font-medium text-accent-strong">
                Next page
              </Link>
            </div>
          )}
        </div>

        {canAssign && (
          <AssignAccessCard
            levels={['workspace', 'election']}
            catalog={catalog}
            customRoles={customRoles}
            permissions={view.permissions}
            defaultRole="admin"
            result={actionData}
          >
            <Field label="Election" hint="Election roles need one. A single permission covers all of them without it.">
              <Select name="election_id" defaultValue="">
                <option value="">Whole workspace</option>
                {elections.map((election) => (
                  <option key={election.id} value={election.id}>
                    {election.title}
                  </option>
                ))}
              </Select>
            </Field>
          </AssignAccessCard>
        )}
      </div>
    </>
  );
}
