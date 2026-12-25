import { SystemShell } from '../../components/shell/app-shell';
import { SYSTEM_NAV, visibleNav } from '../../components/shell/nav';
import { PendingOutlet } from '../../components/shell/pending-outlet';
import { PageHeader } from '../../components/ui/page-header';
import { Tabs } from '../../components/ui/tabs';
import { api, expectData } from '../../lib/api';
import type { Route } from './+types/layout';

/** Workspaces listed in the sidebar switcher. */
const SWITCHER_LIMIT = 20;

export async function clientLoader() {
  const [me, workspaces] = await Promise.all([
    api.GET('/me').then(expectData),
    api.GET('/workspaces', { params: { query: { limit: SWITCHER_LIMIT } } }).then(expectData),
  ]);

  return { user: me.user, permissions: me.permissions, workspaces: workspaces.items };
}

export default function SystemLayout({ loaderData }: Route.ComponentProps) {
  const { user, permissions, workspaces } = loaderData;

  return (
    <SystemShell user={user} workspaces={workspaces} permissions={permissions}>
      <PageHeader eyebrow="All workspaces" title="Who runs Toneflix Ballot" />
      <Tabs
        items={visibleNav(permissions, SYSTEM_NAV).map((item) => ({
          label: item.label,
          to: item.segment ? `/system/${item.segment}` : '/system',
          end: true,
        }))}
      />
      <PendingOutlet scope="tab" context={{ permissions, hasWorkspaces: workspaces.length > 0 }} />
    </SystemShell>
  );
}
