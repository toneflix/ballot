import { describe, expect, it } from 'vitest';
import { Pagination } from '../src/shared/pagination';

describe('Pagination', () => {
  it('clamps the requested limit', () => {
    expect(Pagination.request().limit).toBe(Pagination.DEFAULT_LIMIT);
    expect(Pagination.request(0).limit).toBe(1);
    expect(Pagination.request(10_000).limit).toBe(Pagination.MAX_LIMIT);
  });

  it('reports a next cursor only when an extra row came back', () => {
    const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

    expect(Pagination.fromRows(rows, { limit: 2 })).toEqual({ items: rows.slice(0, 2), nextCursor: 'b' });
    expect(Pagination.fromRows(rows, { limit: 3 })).toEqual({ items: rows, nextCursor: null });
  });
});
