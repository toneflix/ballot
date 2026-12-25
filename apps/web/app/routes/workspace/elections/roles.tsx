import { AssignAccessCard } from '../../../components/access/assign-access-card';
import { RoleList } from '../../../components/ui/role-list';
import { api, expectData } from '../../../lib/api';
import { useElection } from '../../../lib/election';
import { loadAccessChoices, roleAction } from '../../../lib/roles';
import type { Route } from './+types/roles';

const PAGE_SIZE = 100;

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const [roles, choices] = await Promise.all([
    api
      .GET('/elections/{election}/roles', {
        params: { path: { election: params.election }, query: { limit: PAGE_SIZE } },
      })
      .then(expectData),
    loadAccessChoices(params.workspace),
  ]);

  return { assignments: roles.items, ...choices };
}

export async function clientAction({ params, request }: Route.ClientActionArgs) {
  return roleAction(params.workspace, await request.formData(), params.election);
}

export default function ElectionRoles({ loaderData, actionData }: Route.ComponentProps) {
  const { view } = useElection();
  const canAssign = view.permissions.includes('assign_election_roles');

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <RoleList assignments={loaderData.assignments} canRemove={() => canAssign} />

      {canAssign && (
        <AssignAccessCard
          levels={['election']}
          catalog={loaderData.catalog}
          customRoles={loaderData.customRoles}
          permissions={view.permissions}
          defaultRole="umpire"
          result={actionData}
        >
          <p className="text-[11px] text-muted">
            You need two umpires before voting can open. Candidates can't have a role in their own election.
          </p>
        </AssignAccessCard>
      )}
    </div>
  );
}
