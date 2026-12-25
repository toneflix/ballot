import { NavLink } from 'react-router';
import { Icons } from '../ui/icons';
import type { NavItem } from './nav';

export function NavLinks({ base, items }: { base: string; items: NavItem[] }) {
  return (
    <nav className="flex flex-col gap-0.5">
      {items.map((item) => {
        const Icon = Icons[item.icon];

        return (
          <NavLink
            key={item.label}
            to={item.segment ? `${base}/${item.segment}` : base}
            end={!item.segment}
            className={({ isActive, isPending }) =>
              `flex h-9 items-center gap-3 rounded-lg px-3 text-[13px] transition-colors ${
                isActive
                  ? 'bg-graphite-800 font-medium text-white'
                  : isPending
                    ? 'bg-graphite-900 text-white'
                    : 'text-graphite-400 hover:bg-graphite-900 hover:text-white'
              }`
            }
          >
            <Icon />
            {item.label}
          </NavLink>
        );
      })}
    </nav>
  );
}
