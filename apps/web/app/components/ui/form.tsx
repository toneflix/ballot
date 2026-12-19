import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

const CONTROL =
  'h-10 w-full rounded-xl bg-canvas px-3 text-sm font-normal outline-none ring-accent/40 placeholder:text-graphite-400 focus:ring-2 disabled:opacity-60';

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control arrives as children.
    <label className="flex flex-col gap-1.5 text-[13px] font-medium">
      {label}
      {children}
      {hint && <span className="text-[11px] font-normal text-muted">{hint}</span>}
    </label>
  );
}

export function TextInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${CONTROL} ${className}`} {...props} />;
}

export function TextArea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${CONTROL} h-auto min-h-20 py-2.5 ${className}`} {...props} />;
}

export function Select({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${CONTROL} pr-8 ${className}`} {...props} />;
}

export function Checkbox({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="flex items-center gap-2.5 text-[13px]">
      <input type="checkbox" className="size-4 rounded accent-accent-strong" {...props} />
      {label}
    </label>
  );
}

/** A form error or success line. */
export function FormMessage({ tone = 'error', children }: { tone?: 'error' | 'ok'; children: ReactNode }) {
  const styles = tone === 'error' ? 'bg-danger-bg text-danger-fg' : 'bg-accent-tint text-accent-strong';

  return <p className={`rounded-xl px-3.5 py-2.5 text-[13px] ${styles}`}>{children}</p>;
}
