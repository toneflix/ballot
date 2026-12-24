import type { Schemas } from '@ballot/api-client';
import { Link } from 'react-router';
import { initials } from '../../lib/format';
import { Icons } from '../ui/icons';

function WorkspaceMark({ name }: { name: string }) {
  return (
    <span className="grid size-6 shrink-0 place-items-center rounded-md bg-[#f5b544] text-[10px] font-bold text-graphite-950">
      {initials(name)}
    </span>
  );
}

export function WorkspaceSwitcher({
  current,
  workspaces,
  canCreate,
}: {
  /** Null on system screens, which belong to no workspace. */
  current: Schemas['Workspace'] | null;
  workspaces: Schemas['Workspace'][];
  canCreate: boolean;
}) {
  return (
    <details className="group relative">
      <summary className="flex h-11 cursor-pointer list-none items-center gap-2.5 rounded-xl bg-graphite-900 px-3 text-[13px] font-medium text-white hover:bg-graphite-800 [&::-webkit-details-marker]:hidden">
        {current && <WorkspaceMark name={current.name} />}
        <span className="flex-1 truncate">{current?.name ?? 'Choose a workspace'}</span>
        <Icons.chevron className="size-4 text-graphite-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="absolute inset-x-0 top-12 z-20 rounded-xl bg-graphite-900 p-1 shadow-2xl ring-1 ring-white/5">
        {workspaces.map((workspace) => (
          <Link
            key={workspace.id}
            to={`/w/${workspace.slug}`}
            className="flex h-9 items-center gap-2.5 rounded-lg px-2 text-[13px] text-graphite-300 hover:bg-graphite-800 hover:text-white"
          >
            <WorkspaceMark name={workspace.name} />
            <span className="truncate">{workspace.name}</span>
          </Link>
        ))}
        {canCreate && (
          <Link
            to="/workspaces/new"
            className="mt-1 flex h-9 items-center gap-2.5 rounded-lg border-t border-white/5 px-2 text-[13px] text-graphite-300 hover:bg-graphite-800 hover:text-white"
          >
            <span className="grid size-6 place-items-center rounded-md bg-graphite-800 text-[14px] leading-none">
              +
            </span>
            New workspace
          </Link>
        )}
      </div>
    </details>
  );
}
