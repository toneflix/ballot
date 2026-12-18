import type { ImportRowRepository } from '../ports';
import type { ImportRow } from './entities';

type Candidate = Pick<ImportRow, 'position' | 'externalRef' | 'matchMemberId'>;

/**
 * Keeping a duplicate as a member of its own is allowed only when the row matches no registry member and
 * no other row of the file carries its member number, so it cannot twin a member or clash on that number.
 */
export class KeepBothPolicy {
  constructor(private readonly rows: ImportRowRepository) {}

  /** Positions of the candidates that may be kept as their own member. */
  async allowed(jobId: string, candidates: Candidate[]): Promise<Set<number>> {
    const refs = [...new Set(candidates.flatMap((row) => (row.externalRef ? [row.externalRef] : [])))];
    const counts = await this.rows.externalRefCounts(jobId, refs);

    return new Set(
      candidates
        .filter((row) => !row.matchMemberId && (!row.externalRef || (counts.get(row.externalRef) ?? 0) <= 1))
        .map((row) => row.position),
    );
  }
}
