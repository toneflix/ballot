import type { ReactNode } from 'react';

const TONES = {
  accent: 'bg-accent-tint text-accent-strong',
  warn: 'bg-warn-bg text-warn-fg',
  danger: 'bg-danger-bg text-danger-fg',
  neutral: 'bg-canvas text-muted',
  dark: 'bg-white/10 text-accent',
} as const;

export function Badge({
  children,
  tone = 'neutral',
  dot = false,
}: {
  children: ReactNode;
  tone?: keyof typeof TONES;
  dot?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${TONES[tone]}`}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

/** Marks a rehearsal wherever its election is shown. */
export const MockBadge = () => <Badge tone="warn">Mock election</Badge>;

export function StatusBadge({ status, label }: { status: string; label: string }) {
  return (
    <Badge tone={status === 'draft' || status === 'closed' ? 'neutral' : 'accent'} dot={status !== 'draft'}>
      {label}
    </Badge>
  );
}
