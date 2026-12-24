import { Link, useOutletContext } from 'react-router';
import { AssignAccessCard } from '../../components/access/assign-access-card';
import { buttonClass } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { RoleList } from '../../components/ui/role-list';
import { assignerPermission } from '../../lib/access';
import { api, expectData } from '../../lib/api';
import { loadSystemAccessChoices, type SystemContext, systemRoleAction } from '../../lib/roles';
import type { Route } from './+types/people';

const PAGE_SIZE = 50;

export const meta: Route.MetaFunction = () => [{ title: 'System access · Toneflix Ballot' }];

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const cursor = new URL(request.url).searchParams.get('cursor') ?? undefined;
  const [roles, choices] = await Promise.all([
    api.GET('/system/roles', { params: { query: { limit: PAGE_SIZE, cursor } } }).then(expectData),
    loadSystemAccessChoices(),
  ]);

  return { roles, ...choices };
}

export async function clientAction({ request }: Route.ClientActionArgs) {
  return systemRoleAction(await request.formData());
}

export default function SystemPeople({ loaderData, actionData }: Route.ComponentProps) {
  const { roles, catalog, customRoles } = loaderData;
  const { permissions, hasWorkspaces } = useOutletContext<SystemContext>();

  return (
    <>
      {!hasWorkspaces && permissions.includes('create_workspace') && (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <h2 className="text-sm font-semibold">Create your first workspace</h2>
            <p className="mt-1 text-[13px] text-muted">A workspace is an organization that runs its own elections.</p>
          </div>
          <Link to="/workspaces/new" className={buttonClass()}>
            New workspace
          </Link>
        </Card>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <RoleList
            assignments={roles.items}
            canRemove={(assignment) => permissions.includes(assignerPermission(assignment))}
          />
          {roles.next_cursor && (
            <div className="mt-3 text-right text-[13px]">
              <Link to={`?cursor=${roles.next_cursor}`} className="font-medium text-accent-strong">
                Next page
              </Link>
            </div>
          )}
        </div>
        <AssignAccessCard
          levels={['system']}
          catalog={catalog}
          customRoles={customRoles}
          permissions={permissions}
          defaultRole="support"
          result={actionData}
        >
          <p className="text-[11px] text-muted">
            System access covers every workspace and election. Seeing who has voted and signing results stay with each
            election’s umpires.
          </p>
        </AssignAccessCard>
      </div>
    </>
  );
}
