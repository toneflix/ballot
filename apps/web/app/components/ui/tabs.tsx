import { NavLink } from 'react-router';

export function Tabs({ items }: { items: Array<{ label: string; to: string; end?: boolean }> }) {
  return (
    <nav className="mb-6 flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl bg-white p-1 shadow-card">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive, isPending }) =>
            `shrink-0 rounded-lg px-3 py-1.5 text-[13px] transition-colors ${
              isActive
                ? 'bg-canvas font-medium text-ink'
                : isPending
                  ? 'bg-canvas/60 text-ink'
                  : 'text-muted hover:text-ink'
            }`
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
