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

  /** Builds a page from up to `limit + 1` rows fetched in id order. */
  static fromRows<T extends { id: string }>(rows: T[], request: PageRequest): Page<T> {
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;

    return { items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null };
  }
}
