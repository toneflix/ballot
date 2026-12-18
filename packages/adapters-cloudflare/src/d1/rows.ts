import type { PageRequest } from '@ballot/app';

/** Binds for the shared `(?n IS NULL OR id > ?n) ... LIMIT ?m` keyset clause, fetching one extra row. */
export function pageBinds(page: PageRequest): [string | null, number] {
  return [page.cursor ?? null, page.limit + 1];
}

export const toBool = (value: unknown): boolean => value === 1 || value === true;
