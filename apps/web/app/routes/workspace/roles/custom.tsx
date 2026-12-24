import { useSearchParams } from 'react-router';
import { CustomRoleForm } from '../../../components/access/custom-role-form';
import { RoleCatalog } from '../../../components/access/role-catalog';
import { PageHeader } from '../../../components/ui/page-header';
import { Tabs } from '../../../components/ui/tabs';
import { customRoleAction, loadAccessChoices } from '../../../lib/roles';
import { workspaceViews } from '../../../lib/workspace';
import { roleTabs } from '../roles';
import type { Route } from './+types/custom';

export const meta: Route.MetaFunction = () => [{ title: 'Custom roles · Toneflix Ballot' }];

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const [view, choices] = await Promise.all([
    workspaceViews.load(params.workspace),
    loadAccessChoices(params.workspace),
  ]);

  return { view, ...choices };
}

export async function clientAction({ params, request }: Route.ClientActionArgs) {
  return customRoleAction(params.workspace, await request.formData());
}

export default function WorkspaceCustomRoles({ loaderData, actionData }: Route.ComponentProps) {
  const { view, catalog, customRoles } = loaderData;
  const [search] = useSearchParams();
  const canManage = view.permissions.includes('manage_workspace_roles');
  const editing = customRoles.find((role) => role.id === search.get('edit') && role.workspace_id);

  return (
    <>
      <PageHeader eyebrow={view.workspace.name} title="Roles" />
      <Tabs items={roleTabs(view.workspace.slug)} />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <RoleCatalog
          customRoles={customRoles}
          builtInRoles={catalog.roles.filter((entry) => entry.scope_type !== 'system')}
          canEdit={(role) => canManage && role.workspace_id !== null}
        />
        {canManage && (
          <CustomRoleForm
            key={`${editing?.id ?? 'new'}-${customRoles.length}`}
            role={editing}
            levels={['workspace', 'election']}
            catalog={catalog}
            result={actionData}
          />
        )}
      </div>
    </>
  );
}
