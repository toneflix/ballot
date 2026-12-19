import type { ReactNode } from 'react';
import { initials } from '../../lib/format';

/** One selectable row on the ballot: avatar, name and a round check. */
export function ChoiceRow({
  name,
  label,
  checked,
  onSelect,
  abstain = false,
  group,
}: {
  name: string;
  label: ReactNode;
  checked: boolean;
  onSelect: () => void;
  abstain?: boolean;
  group: string;
}) {
  return (
    <label
      className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${
        checked ? 'bg-accent-tint ring-2 ring-accent' : 'bg-canvas hover:bg-[#efefed]'
      }`}
    >
      <input type="radio" name={group} checked={checked} onChange={onSelect} className="sr-only" />
      <span
        className={`grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
          checked ? 'bg-accent text-white' : 'bg-graphite-300/50 text-graphite-700'
        }`}
      >
        {abstain ? '–' : initials(name)}
      </span>
      <span className={`flex-1 text-sm ${abstain ? 'text-muted' : 'font-medium'}`}>{label}</span>
      <span
        className={`grid size-5 place-items-center rounded-full ${
          checked ? 'bg-accent-strong text-white' : 'ring-1 ring-graphite-300'
        }`}
      >
        {checked && (
          <svg viewBox="0 0 16 16" className="size-3" fill="none" aria-hidden="true">
            <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        )}
      </span>
    </label>
  );
}
