/** Keyset pagination: rows are ordered by id and `cursor` is the last id of the previous page. */
export interface PageRequest {
  limit: number;
  cursor?: string | undefined;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export class Pagination {
  static readonly DEFAULT_LIMIT = 25;
  static readonly MAX_LIMIT = 100;

  static request(limit?: number, cursor?: string | null): PageRequest {
    const bounded = Math.min(Math.max(Math.trunc(limit ?? Pagination.DEFAULT_LIMIT), 1), Pagination.MAX_LIMIT);

    return { limit: bounded, cursor: cursor ?? undefined };
  }

  /** Builds a page from up to `limit + 1` rows fetched in key order; the cursor is the last row's key. */
  static fromRows<T extends { id: string }>(rows: T[], request: PageRequest): Page<T>;
  static fromRows<T>(rows: T[], request: PageRequest, key: (row: T) => string): Page<T>;
  static fromRows<T>(rows: T[], request: PageRequest, key?: (row: T) => string): Page<T> {
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.at(-1);
    const cursorOf = key ?? ((row: T) => (row as { id: string }).id);

    return { items, nextCursor: hasMore && last !== undefined ? cursorOf(last) : null };
  }
}
