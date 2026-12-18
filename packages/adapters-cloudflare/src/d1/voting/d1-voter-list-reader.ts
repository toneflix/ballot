import type { ListedVoter, Page, PageRequest, RosterEntry, VoterListReader } from '@ballot/app';
import { Pagination } from '@ballot/app';
import { pageBinds } from '../rows';

interface ListedVoterRow {
  entry_id: string;
  election_id: string;
  member_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  external_ref: string | null;
}

interface RosterRow {
  id: string;
  full_name: string;
  external_ref: string | null;
  method: RosterEntry['accreditationMethod'];
}

const SELECT_LISTED = `SELECT e.id AS entry_id, e.election_id, m.id AS member_id, m.full_name, m.email, m.phone, m.external_ref
  FROM voter_list_entries e JOIN members m ON m.id = e.member_id`;

const toVoter = (row: ListedVoterRow): ListedVoter => ({
  entryId: row.entry_id,
  electionId: row.election_id,
  memberId: row.member_id,
  fullName: row.full_name,
  email: row.email,
  phone: row.phone,
  externalRef: row.external_ref,
});

/** Reads the election's voter list joined with the registry. Removed entries never match. */
export class D1VoterListReader implements VoterListReader {
  constructor(private readonly db: D1Database) {}

  async findByContact(
    electionId: string,
    contact: { email?: string; phone?: string },
    limit: number,
  ): Promise<ListedVoter[]> {
    const { results } = await this.db
      .prepare(
        `${SELECT_LISTED}
          WHERE e.election_id = ?1 AND e.status = 'listed'
            AND ((?2 IS NOT NULL AND m.email = ?2) OR (?3 IS NOT NULL AND m.phone = ?3))
          LIMIT ?4`,
      )
      .bind(electionId, contact.email ?? null, contact.phone ?? null, limit)
      .all<ListedVoterRow>();

    return results.map(toVoter);
  }

  async findByMemberRef(electionId: string, memberRef: string): Promise<ListedVoter | null> {
    const row = await this.db
      .prepare(
        `${SELECT_LISTED} WHERE e.election_id = ? AND e.status = 'listed' AND lower(m.external_ref) = lower(?) LIMIT 1`,
      )
      .bind(electionId, memberRef)
      .first<ListedVoterRow>();

    return row ? toVoter(row) : null;
  }

  async findByEntry(entryId: string): Promise<ListedVoter | null> {
    const row = await this.db
      .prepare(`${SELECT_LISTED} WHERE e.id = ? AND e.status = 'listed'`)
      .bind(entryId)
      .first<ListedVoterRow>();

    return row ? toVoter(row) : null;
  }

  async findByMember(electionId: string, memberId: string): Promise<ListedVoter | null> {
    const row = await this.db
      .prepare(`${SELECT_LISTED} WHERE e.election_id = ? AND e.member_id = ? AND e.status = 'listed'`)
      .bind(electionId, memberId)
      .first<ListedVoterRow>();

    return row ? toVoter(row) : null;
  }

  async searchByName(electionId: string, query: string, limit: number): Promise<ListedVoter[]> {
    const { results } = await this.db
      .prepare(
        `${SELECT_LISTED}
          WHERE e.election_id = ? AND e.status = 'listed' AND lower(m.full_name) LIKE ? ESCAPE '\\'
          ORDER BY m.full_name
          LIMIT ?`,
      )
      .bind(electionId, `%${escapeLike(query.toLowerCase())}%`, limit)
      .all<ListedVoterRow>();

    return results.map(toVoter);
  }

  async countListed(electionId: string): Promise<number> {
    const row = await this.db
      .prepare(`SELECT COUNT(*) AS total FROM voter_list_entries WHERE election_id = ? AND status = 'listed'`)
      .bind(electionId)
      .first<{ total: number }>();

    return row?.total ?? 0;
  }

  async roster(electionId: string, query: string | undefined, page: PageRequest): Promise<Page<RosterEntry>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare(
        `SELECT e.id, m.full_name, m.external_ref, a.method
           FROM voter_list_entries e
           JOIN members m ON m.id = e.member_id
           LEFT JOIN accreditations a ON a.entry_id = e.id
          WHERE e.election_id = ?1 AND e.status = 'listed'
            AND (?2 IS NULL OR e.id > ?2)
            AND (?3 IS NULL OR lower(m.full_name) LIKE ?3 ESCAPE '\\' OR lower(m.external_ref) LIKE ?3 ESCAPE '\\')
          ORDER BY e.id
          LIMIT ?4`,
      )
      .bind(electionId, cursor, query ? `%${escapeLike(query.toLowerCase())}%` : null, limit)
      .all<RosterRow>();

    return Pagination.fromRows(
      results.map((row) => ({
        id: row.id,
        fullName: row.full_name,
        externalRef: row.external_ref,
        accreditationMethod: row.method,
        votedOn: null,
      })),
      page,
    );
  }
}

const escapeLike = (text: string) => text.replace(/[\\%_]/g, (char) => `\\${char}`);
