import type { Schemas } from '@ballot/api-client';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { Icons } from '../ui/icons';
import { Logo } from '../ui/logo';
import { SYSTEM_NAV, visibleNav } from './nav';
import { NavLinks } from './nav-links';
import { UserMenu } from './user-menu';
import { WorkspaceSwitcher } from './workspace-switcher';

interface ShellProps {
  user: Schemas['User'];
  workspaces: Schemas['Workspace'][];
  children: ReactNode;
}

interface FrameProps extends ShellProps {
  workspace: Schemas['Workspace'] | null;
  systemPermissions: Schemas['Permission'][];
  nav: ReactNode;
}

/** Graphite sidebar on desktop; a top bar with a fold-out menu on small screens. */
function Frame({ user, workspace, workspaces, systemPermissions, nav, children }: FrameProps) {
  const { pathname } = useLocation();
  const [systemHome] = visibleNav(systemPermissions, SYSTEM_NAV);

  const panel = (
    <>
      <WorkspaceSwitcher
        key={pathname}
        current={workspace}
        workspaces={workspaces}
        canCreate={systemPermissions.includes('create_workspace')}
      />
      <div className="mt-5 flex-1">{nav}</div>
      {workspace && systemHome && (
        <div className="mb-2 border-t border-white/5 pt-2">
          <NavLinks base="/system" items={[{ ...systemHome, label: 'Who runs this', icon: 'roles' }]} />
        </div>
      )}
      <UserMenu user={user} />
    </>
  );

  return (
    <div className="min-h-dvh md:pl-60">
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col bg-graphite-950 px-3 pt-5 pb-3 md:flex">
        <Link to="/workspaces" className="mb-6 px-2">
          <Logo />
        </Link>
        {panel}
      </aside>

      <details key={pathname} className="group sticky top-0 z-30 bg-graphite-950 md:hidden">
        <summary className="flex h-14 list-none items-center justify-between px-4 [&::-webkit-details-marker]:hidden">
          <Logo />
          <span className="flex items-center gap-2 text-[13px] text-graphite-300">
            <span className="max-w-40 truncate">{workspace?.name ?? 'All workspaces'}</span>
            <span className="grid size-9 place-items-center rounded-lg bg-graphite-900 text-white">
              <Icons.menu />
              <span className="sr-only">Menu</span>
            </span>
          </span>
        </summary>
        <div className="flex flex-col px-3 pb-3">{panel}</div>
      </details>

      <main className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-9">{children}</main>
    </div>
  );
}

/** The shell around one workspace's screens. */
export function AppShell({
  permissions,
  ...frame
}: Omit<FrameProps, 'nav'> & { workspace: Schemas['Workspace']; permissions: Schemas['Permission'][] }) {
  return <Frame {...frame} nav={<NavLinks base={`/w/${frame.workspace.slug}`} items={visibleNav(permissions)} />} />;
}

/** The shell around system screens, which belong to no workspace. */
export function SystemShell({ permissions, ...frame }: ShellProps & { permissions: Schemas['Permission'][] }) {
  return (
    <Frame
      {...frame}
      workspace={null}
      systemPermissions={permissions}
      nav={<NavLinks base="/system" items={visibleNav(permissions, SYSTEM_NAV)} />}
    />
  );
}
