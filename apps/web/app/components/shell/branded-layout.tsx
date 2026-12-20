import { brandStyle, logoUrl } from "../../lib/branding";

import { Logo } from "../ui/logo";
import type { ReactNode } from "react";
import type { Schemas } from "@ballot/api-client";
import { initials } from "../../lib/format";

/** The organiser's logo, or their initials when there is none. */
export function WorkspaceLogo({
  branding,
  size = "sm",
}: {
  branding: Schemas["Branding"];
  size?: "sm" | "lg";
}) {
  const url = logoUrl(branding.logo_path);
  const box =
    size === "lg"
      ? "size-20 rounded-2xl text-2xl"
      : "size-7 rounded-lg text-[11px]";

  return url ? (
    <img
      src={url}
      alt=""
      className={`${box} shrink-0 bg-white object-contain`}
    />
  ) : (
    <span
      className={`${box} grid shrink-0 place-items-center bg-[#f5b544] font-bold text-graphite-950`}
    >
      {initials(branding.workspace_name)}
    </span>
  );
}

/**
 * Frame for public and voter pages: a dark header in the workspace's colours with its logo and name,
 * the page on a light canvas, and the Toneflix Ballot mark in the footer.
 */
export function BrandedLayout({
  branding,
  badge,
  header,
  children,
}: {
  branding: Schemas["Branding"];
  badge?: ReactNode;
  header: ReactNode;
  children: ReactNode;
}) {
  return (
    <div style={brandStyle(branding.palette)} className="min-h-dvh">
      <header className="bg-[var(--color-brand-dark)] pb-24 text-white">
        <div className="mx-auto max-w-5xl px-4 pt-6 md:px-6">
          <div className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2.5">
              <WorkspaceLogo branding={branding} />
              <span className="truncate text-[13px] font-semibold">
                {branding.workspace_name}
              </span>
            </span>
            {badge}
          </div>
          <div className="mt-8">{header}</div>
        </div>
      </header>
      <main className="mx-auto -mt-16 max-w-5xl px-4 pb-10 md:px-6">
        {children}
      </main>
      <footer className="flex items-center justify-center gap-2 pb-10 text-[12px] text-muted">
        <span>Powered by</span>
        <span className="scale-90">
          <Logo tone="dark" />
        </span>
      </footer>
    </div>
  );
}
