import type { ReactNode } from 'react';
import { Card } from './card';
import { Logo } from './logo';

const TABLE_ROWS = ['w-40', 'w-52', 'w-36', 'w-48', 'w-44', 'w-32'];
const FORM_FIELDS = ['w-16', 'w-24', 'w-20', 'w-28'];
const NAV_ITEMS = ['w-20', 'w-20', 'w-28', 'w-14', 'w-20', 'w-16'];
const OFFICES = ['w-24', 'w-32', 'w-28'];

/** One placeholder block; size and colour come from `className`. */
function Bone({ className }: { className: string }) {
  return <span className={`block max-w-full animate-pulse rounded-lg motion-reduce:animate-none ${className}`} />;
}

/** Announces the wait once and hides the placeholder shapes from assistive technology. */
function Loading({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

function TableBones() {
  return (
    <Card className="overflow-hidden">
      <div className="px-5 pt-5 pb-4">
        <Bone className="h-4 w-28 bg-graphite-300/40" />
      </div>
      {TABLE_ROWS.map((width) => (
        <div key={width} className="flex items-center justify-between gap-6 border-t border-canvas px-5 py-4">
          <Bone className={`h-3.5 bg-graphite-300/40 ${width}`} />
          <Bone className="hidden h-3.5 w-24 bg-graphite-300/25 sm:block" />
          <Bone className="h-3.5 w-16 bg-graphite-300/25" />
        </div>
      ))}
    </Card>
  );
}

function FormBones() {
  return (
    <Card className="flex max-w-2xl flex-col gap-5 p-5">
      {FORM_FIELDS.map((width) => (
        <div key={width}>
          <Bone className={`h-3 bg-graphite-300/40 ${width}`} />
          <Bone className="mt-2 h-10 w-full bg-canvas" />
        </div>
      ))}
      <Bone className="h-10 w-32 bg-graphite-300/40" />
    </Card>
  );
}

function PageBones({ pathname = '' }: { pathname?: string }) {
  return (
    <>
      <Bone className="h-3 w-32 bg-graphite-300/40" />
      <Bone className="mt-3 mb-7 h-8 w-64 bg-graphite-300/50" />
      {pathname.includes('/settings') ? <FormBones /> : <TableBones />}
    </>
  );
}

/** A page inside the workspace shell: heading, then a form for settings pages or a table for the rest. */
export function PageSkeleton({ pathname }: { pathname?: string }) {
  return (
    <Loading>
      <PageBones pathname={pathname} />
    </Loading>
  );
}

/** The content under a row of tabs. */
export function TabSkeleton() {
  return (
    <Loading>
      <TableBones />
    </Loading>
  );
}

/** The workspace shell and its page, shown when the app opens on a workspace link. */
export function WorkspaceSkeleton() {
  return (
    <div className="min-h-dvh md:pl-60">
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col bg-graphite-950 px-3 pt-5 md:flex">
        <div className="mb-6 px-2">
          <Logo />
        </div>
        <div aria-hidden="true">
          <Bone className="h-11 w-full bg-graphite-900" />
          <div className="mt-8 flex flex-col gap-6 px-3">
            {NAV_ITEMS.map((width, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the placeholder list never changes.
              <Bone key={index} className={`h-3 bg-graphite-800 ${width}`} />
            ))}
          </div>
        </div>
      </aside>
      <div className="flex h-14 items-center bg-graphite-950 px-4 md:hidden">
        <Logo />
      </div>
      <main className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-9">
        <PageSkeleton />
      </main>
    </div>
  );
}

/** The public results page before its election and branding are known. */
export function ResultsSkeleton() {
  return (
    <Loading className="min-h-dvh">
      <div className="bg-graphite-950 pb-24">
        <div className="mx-auto max-w-5xl px-4 pt-6 md:px-6">
          <Bone className="h-7 w-40 bg-graphite-800" />
          <Bone className="mt-8 h-10 w-80 bg-graphite-800" />
          <Bone className="mt-3 h-3 w-48 bg-graphite-900" />
        </div>
      </div>
      <div className="mx-auto -mt-16 max-w-5xl px-4 md:px-6">
        <Bone className="mb-4 h-11 w-72 bg-white shadow-card" />
        <TableBones />
      </div>
    </Loading>
  );
}

/** A voter step before its election is known, in the voter frame. */
export function VoterSkeleton() {
  return (
    <Loading className="min-h-dvh bg-graphite-950 sm:py-10">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col overflow-hidden sm:min-h-0 sm:rounded-[28px]">
        <div className="px-6 pt-7 pb-14">
          <Bone className="h-6 w-36 bg-graphite-800" />
          <Bone className="mt-6 h-8 w-64 bg-graphite-800" />
          <Bone className="mt-3 h-3 w-48 bg-graphite-900" />
        </div>
        <div className="-mt-7 flex flex-1 flex-col gap-4 rounded-t-[28px] bg-canvas px-5 pt-6 pb-8 sm:px-6">
          {OFFICES.map((width) => (
            <div key={width} className="rounded-2xl bg-white p-5 shadow-card">
              <Bone className={`h-3.5 bg-graphite-300/40 ${width}`} />
              <Bone className="mt-4 h-11 w-full bg-canvas" />
            </div>
          ))}
          <Bone className="h-13 w-full bg-graphite-300/40" />
        </div>
      </div>
    </Loading>
  );
}
