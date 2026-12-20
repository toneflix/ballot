export function Logo({ tone = "light" }: { tone?: "light" | "dark" }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="grid size-7 place-items-center rounded-lg bg-ballot shadow-button">
        <svg
          viewBox="0 0 16 16"
          className="size-4 text-white"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M3.5 8.5l3 3 6-7"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span
        className={`text-[15px] font-semibold tracking-tight ${tone === "light" ? "text-white" : "text-ink"}`}
      >
        Toneflix Ballot
      </span>
    </span>
  );
}
