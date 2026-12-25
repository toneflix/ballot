import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { initials } from '../../lib/format';
import { MockBadge } from '../ui/badge';
import { Logo } from '../ui/logo';

export function WorkspaceMark({ name }: { name: string }) {
  return (
    <span className="flex items-center gap-2 text-[13px] font-semibold text-white">
      <span className="grid size-6 place-items-center rounded-md bg-[#F7C04A] text-[10px] font-bold text-ink">
        {initials(name)}
      </span>
      {name}
    </span>
  );
}

/** The voter-facing frame: a graphite header with the election, then a light sheet for the step. */
export function VoterScreen({
  workspace,
  title,
  subtitle,
  step,
  back,
  brand = false,
  mock = false,
  hero,
  footer,
  children,
}: {
  workspace?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  step?: string;
  back?: string;
  brand?: boolean;
  mock?: boolean;
  hero?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-graphite-950 sm:py-10">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col overflow-hidden bg-graphite-950 sm:min-h-0 sm:rounded-[28px] sm:shadow-card">
        <header className="px-6 pt-7 pb-14 text-white">
          <div className="mb-6 flex items-center justify-between gap-3 text-xs text-graphite-400">
            {back ? (
              <Link to={back} className="font-medium text-white hover:underline">
                ‹ Back
              </Link>
            ) : brand ? (
              <Logo />
            ) : workspace ? (
              <WorkspaceMark name={workspace} />
            ) : (
              <span />
            )}
            {step && <span className="font-medium">{step}</span>}
          </div>
          {brand && workspace && (
            <div className="mb-2">
              <WorkspaceMark name={workspace} />
            </div>
          )}
          {hero}
          {mock && (
            <div className="mb-2">
              <MockBadge />
            </div>
          )}
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 text-[13px] leading-relaxed text-graphite-400">{subtitle}</p>}
        </header>
        <main className="-mt-7 flex flex-1 flex-col rounded-t-[28px] bg-canvas px-5 pt-6 pb-8 sm:px-6">
          {children}
          {footer && <div className="mt-auto pt-8">{footer}</div>}
        </main>
      </div>
    </div>
  );
}

export function VoterNotice({ tone = 'warn', children }: { tone?: 'warn' | 'accent' | 'danger'; children: ReactNode }) {
  const styles = {
    warn: 'bg-warn-bg text-warn-fg',
    accent: 'bg-accent-tint text-accent-strong',
    danger: 'bg-[#FDECEC] text-[#A1262B]',
  }[tone];

  return <p className={`rounded-xl px-3.5 py-3 text-[13px] leading-relaxed ${styles}`}>{children}</p>;
}

export function VoterField({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed in as children
    <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
      {label}
      {hint && <span className="-mt-1 text-xs font-normal text-muted">{hint}</span>}
      {children}
    </label>
  );
}

export const inputClass =
  'h-12 rounded-xl bg-white px-4 text-[15px] font-normal shadow-card outline-none ring-accent/40 placeholder:text-graphite-400 focus:ring-2';

export const textareaClass =
  'min-h-28 rounded-xl bg-white px-4 py-3 text-[15px] font-normal shadow-card outline-none ring-accent/40 placeholder:text-graphite-400 focus:ring-2';

export const bigButtonClass = 'h-13 w-full rounded-2xl text-[15px]';
