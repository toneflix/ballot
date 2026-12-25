import { AppShell } from '../../components/shell/app-shell';
import { PendingOutlet } from '../../components/shell/pending-outlet';
import { api, expectData } from '../../lib/api';
import { workspaceViews } from '../../lib/workspace';
import type { Route } from './+types/layout';

/** Workspaces listed in the sidebar switcher. */
const SWITCHER_LIMIT = 20;

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const [me, view, workspaces] = await Promise.all([
    api.GET('/me').then(expectData),
    workspaceViews.load(params.workspace),
    api.GET('/workspaces', { params: { query: { limit: SWITCHER_LIMIT } } }).then(expectData),
  ]);

  const systemPermissions = (me as { permissions?: string[] }).permissions ?? [];

  return {
    user: me.user,
    view,
    workspaces: workspaces.items,
    canCreateWorkspace: systemPermissions.includes('create_workspace'),
  };
}

export default function WorkspaceLayout({ loaderData }: Route.ComponentProps) {
  const { user, view, workspaces, canCreateWorkspace } = loaderData;

  return (
    <AppShell
      user={user}
      workspace={view.workspace}
      workspaces={workspaces}
      permissions={view.permissions}
      canCreateWorkspace={canCreateWorkspace}
    >
      <PendingOutlet scope="page" />
    </AppShell>
  );
}
