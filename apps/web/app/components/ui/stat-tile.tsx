import type { ReactNode } from 'react';

const TONES = {
  plain: 'bg-white text-ink',
  warn: 'bg-warn-bg text-warn-fg',
  danger: 'bg-danger-bg text-danger-fg',
} as const;

export function StatTile({
  label,
  value,
  tone = 'plain',
  children,
}: {
  label: string;
  value: ReactNode;
  tone?: keyof typeof TONES;
  children?: ReactNode;
}) {
  return (
    <div className={`rounded-2xl p-5 shadow-card ${TONES[tone]}`}>
      <p className={`text-xs ${tone === 'plain' ? 'text-muted' : ''}`}>{label}</p>
      <p className="mt-2 text-[28px] font-semibold tracking-tight">{value}</p>
      {children && <div className="mt-1 text-[11px]">{children}</div>}
    </div>
  );
}
