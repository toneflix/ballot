export function Logo({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  return (
    <span className="flex items-center gap-2.5">
      <img src="/logo.svg" alt="" width={32} height={32} className="size-8" />
      <span className={`text-[15px] font-semibold tracking-tight ${tone === 'light' ? 'text-white' : 'text-ink'}`}>
        Toneflix Ballot
      </span>
    </span>
  );
}
