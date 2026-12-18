import type { ReactNode } from 'react';
import { Logo } from './logo';

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo tone="dark" />
        </div>
        <section className="rounded-2xl bg-white p-6 shadow-card sm:p-7">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {children}
        </section>
      </div>
    </main>
  );
}

export function Notice({ tone, children }: { tone: 'accent' | 'warn'; children: ReactNode }) {
  const styles = tone === 'accent' ? 'bg-accent-tint text-accent-strong' : 'bg-warn-bg text-warn-fg';

  return <p className={`mt-4 rounded-xl px-3.5 py-3 text-[13px] leading-relaxed ${styles}`}>{children}</p>;
}
