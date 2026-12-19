import type { BallotOffice, BallotSheet, BallotSheetReader, NominationOffice, OfficeReader } from '@ballot/app';
import { toBool } from '../rows';

/** Upper bounds on one ballot. An alumni election is far below both. */
const MAX_OFFICES = 50;
const MAX_CANDIDATES = 1000;

interface OfficeRow {
  id: string;
  election_id: string;
  title: string;
  seats: number;
  allow_abstain: number;
  position: number;
}

interface CandidateRow {
  id: string;
  office_id: string;
  name: string;
  photo_key: string | null;
}

/** Reads offices and candidates from the admin track's tables. */
export class D1BallotSheetReader implements BallotSheetReader, OfficeReader {
  constructor(private readonly db: D1Database) {}

  async forElection(electionId: string): Promise<BallotSheet> {
    const [offices, candidates] = await this.db.batch<OfficeRow | CandidateRow>([
      this.db
        .prepare('SELECT * FROM offices WHERE election_id = ? ORDER BY position, id LIMIT ?')
        .bind(electionId, MAX_OFFICES + 1),
      this.db
        .prepare(
          'SELECT id, office_id, name, photo_key FROM candidates WHERE election_id = ? ORDER BY position, id LIMIT ?',
        )
        .bind(electionId, MAX_CANDIDATES + 1),
    ]);

    const officeRows = (offices?.results ?? []) as OfficeRow[];
    const candidateRows = (candidates?.results ?? []) as CandidateRow[];
    if (officeRows.length > MAX_OFFICES || candidateRows.length > MAX_CANDIDATES) {
      throw new Error(`Election ${electionId} has more than ${MAX_OFFICES} offices or ${MAX_CANDIDATES} candidates.`);
    }
    if (officeRows.length > MAX_OFFICES || candidateRows.length > MAX_CANDIDATES) {
      throw new Error(`Election ${electionId} has more than ${MAX_OFFICES} offices or ${MAX_CANDIDATES} candidates.`);
    }

    return {
      offices: officeRows.map(
        (office): BallotOffice => ({
          id: office.id,
          title: office.title,
          seats: office.seats,
          allow_abstain: toBool(office.allow_abstain),
          position: office.position,
          candidates: candidateRows
            .filter((candidate) => candidate.office_id === office.id)
            .map((candidate) => ({ id: candidate.id, name: candidate.name, photo_key: candidate.photo_key })),
        }),
      ),
    };
  }

  async findById(id: string): Promise<NominationOffice | null> {
    const row = await this.db
      .prepare('SELECT id, election_id, title FROM offices WHERE id = ?')
      .bind(id)
      .first<OfficeRow>();

    return row ? { id: row.id, electionId: row.election_id, title: row.title } : null;
  }

  async listForElection(electionId: string, limit: number): Promise<NominationOffice[]> {
    const { results } = await this.db
      .prepare('SELECT id, election_id, title FROM offices WHERE election_id = ? ORDER BY position, id LIMIT ?')
      .bind(electionId, limit)
      .all<OfficeRow>();

    return results.map((row) => ({ id: row.id, electionId: row.election_id, title: row.title }));
  }
}
