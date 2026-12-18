import type { ReactNode } from 'react';
import { Card } from './card';

export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="px-6 py-14 text-center">
      <div className="mx-auto mb-4 grid size-11 place-items-center rounded-xl bg-accent-tint text-accent-strong">
        <svg viewBox="0 0 20 20" className="size-5" fill="none" aria-hidden="true">
          <path d="M4 10h12M10 4v12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </div>
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted">{children}</p>
    </Card>
  );
}
