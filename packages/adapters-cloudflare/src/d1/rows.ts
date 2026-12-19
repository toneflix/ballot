import type { PageRequest } from '@ballot/app';

/** Binds for the shared `(?n IS NULL OR id > ?n) ... LIMIT ?m` keyset clause, fetching one extra row. */
export function pageBinds(page: PageRequest): [string | null, number] {
  return [page.cursor ?? null, page.limit + 1];
}

export const toBool = (value: unknown): boolean => value === 1 || value === true;

export function parseJson<T>(value: string | null, fallback: T): T {
  if (value === null || value === '') {
    return fallback;
  }

  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

/** A LIKE pattern matching `text` anywhere, with its wildcards escaped by backslash. */
export function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}
