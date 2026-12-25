import { initials } from '../../lib/format';

const CANDIDATES = [
  { name: 'Ngozi Umeh', picked: true },
  { name: 'Femi Alabi', picked: false },
  { name: 'Halima Sani', picked: false },
];

function Tick({ className }: { className: string }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-full bg-accent text-white ${className}`}>
      <svg viewBox="0 0 16 16" className="size-3/5" fill="none" aria-hidden="true">
        <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** A marked example ballot, with the note a voter sees once it is in. */
export function BallotPicture() {
  return (
    <figure className="mx-auto w-full max-w-md">
      <div className="rounded-3xl bg-white p-6 pb-20 text-ink sm:p-7 sm:pb-20">
        <p className="text-lg font-semibold">Who should be president?</p>
        <ul className="mt-5 flex flex-col gap-2.5">
          {CANDIDATES.map((candidate) => (
            <li
              key={candidate.name}
              className={`flex items-center gap-3 rounded-2xl px-4 py-3.5 text-[15px] ${
                candidate.picked ? 'bg-accent-tint font-semibold ring-2 ring-accent' : 'bg-canvas'
              }`}
            >
              <span className="grid size-10 place-items-center rounded-full bg-white text-[13px] font-semibold text-muted">
                {initials(candidate.name)}
              </span>
              <span className="flex-1">{candidate.name}</span>
              {candidate.picked && <Tick className="size-6" />}
            </li>
          ))}
        </ul>
      </div>
      <div className="relative -mt-12 ml-6 flex items-center gap-4 rounded-2xl bg-graphite-800 p-5 shadow-2xl sm:-mr-6 sm:ml-12">
        <Tick className="size-11" />
        <p className="text-[15px] leading-snug text-graphite-300">
          <span className="block font-semibold text-white">Your vote is in</span>
          Only you know who you picked.
        </p>
      </div>
    </figure>
  );
}
