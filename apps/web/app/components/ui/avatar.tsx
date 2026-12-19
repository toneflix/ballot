import { initials } from '../../lib/format';

const PALETTE = ['bg-accent-tint text-accent-strong', 'bg-[#eaf0ff] text-[#2b54c9]', 'bg-[#fdeef6] text-[#b3246f]'];

/** Initials in a soft circle, coloured by name so a list stays easy to scan. */
export function Avatar({ name }: { name: string }) {
  const tone = PALETTE[[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % PALETTE.length];

  return (
    <span className={`grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${tone}`}>
      {initials(name)}
    </span>
  );
}
