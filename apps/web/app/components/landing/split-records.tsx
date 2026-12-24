import type { ReactNode } from 'react';

const VOTERS = [
  { name: 'Adaeze Okafor', voted: '18 Dec' },
  { name: 'Tunde Bello', voted: '18 Dec' },
  { name: 'Amina Yusuf', voted: null },
  { name: 'Chidi Eze', voted: '19 Dec' },
];

const BALLOTS = [
  { id: '3f9a07c2', choice: 'Ngozi Umeh' },
  { id: '81d4be60', choice: 'Abstained' },
  { id: 'c27e5a19', choice: 'Femi Alabi' },
];

function Sheet({
  title,
  audience,
  total,
  className,
  children,
}: {
  title: string;
  audience: string;
  total: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <section className={`rounded-2xl bg-white p-5 text-ink ${className}`}>
      <header className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="text-[12px] text-muted">{audience}</span>
      </header>
      <ul className="mt-3 divide-y divide-canvas text-[13px]">{children}</ul>
      <p className="mt-3 text-[12px] font-medium text-accent-strong">{total}</p>
    </section>
  );
}

/** An example election's two records: who voted, and what was chosen, with nothing joining them. */
export function SplitRecords() {
  return (
    <figure>
      <Sheet title="Who has voted" audience="Umpires only" total="3 people have voted" className="sm:mr-16">
        {VOTERS.map((voter) => (
          <li key={voter.name} className="flex justify-between gap-3 py-2.5">
            <span className="font-medium">{voter.name}</span>
            <span className="text-muted">{voter.voted ? `Voted ${voter.voted}` : 'Not yet'}</span>
          </li>
        ))}
      </Sheet>
      <div className="flex items-center gap-3 py-4 text-[13px] font-medium text-accent">
        <span className="h-px flex-1 border-t border-dashed border-graphite-500" />
        Nothing links these two records
        <span className="h-px flex-1 border-t border-dashed border-graphite-500" />
      </div>
      <Sheet title="Ballot box" audience="Public after voting closes" total="3 ballots in the box" className="sm:ml-16">
        {BALLOTS.map((ballot) => (
          <li key={ballot.id} className="flex justify-between gap-3 py-2.5">
            <span className="font-mono text-[12px] leading-5 text-muted">{ballot.id}</span>
            <span className="font-medium">{ballot.choice}</span>
          </li>
        ))}
      </Sheet>
      <figcaption className="mt-4 text-[12px] text-graphite-400">Example election with made-up names.</figcaption>
    </figure>
  );
}
