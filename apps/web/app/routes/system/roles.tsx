import { useOutletContext, useSearchParams } from 'react-router';
import { CustomRoleForm } from '../../components/access/custom-role-form';
import { RoleCatalog } from '../../components/access/role-catalog';
import { customRoleAction, loadSystemAccessChoices, type SystemContext } from '../../lib/roles';
import type { Route } from './+types/roles';

export const meta: Route.MetaFunction = () => [{ title: 'Shared roles · Toneflix Ballot' }];

export const clientLoader = () => loadSystemAccessChoices();

export async function clientAction({ request }: Route.ClientActionArgs) {
  return customRoleAction(null, await request.formData());
}

export default function SystemRoles({ loaderData, actionData }: Route.ComponentProps) {
  const { catalog, customRoles } = loaderData;
  const { permissions } = useOutletContext<SystemContext>();
  const [search] = useSearchParams();
  const canManage = permissions.includes('manage_system_roles');
  const editing = customRoles.find((role) => role.id === search.get('edit'));

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <RoleCatalog customRoles={customRoles} builtInRoles={catalog.roles} canEdit={() => canManage} />
      {canManage && (
        <CustomRoleForm
          key={`${editing?.id ?? 'new'}-${customRoles.length}`}
          role={editing}
          levels={['system', 'workspace', 'election']}
          catalog={catalog}
          result={actionData}
        />
      )}
    </div>
  );
}
