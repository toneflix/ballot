import type { Page, PageRequest, VoterListEntry, VoterListMember, VoterListRepository, VoterStatus } from '@ballot/app';
import { Pagination } from '@ballot/app';
import { likePattern, pageBinds } from './rows';

interface EntryRow {
  id: string;
  election_id: string;
  member_id: string;
  status: VoterStatus;
  created_at: string;
}

interface ListedRow extends EntryRow {
  full_name: string;
  email: string | null;
  phone: string | null;
  external_ref: string | null;
}

const toEntry = (row: EntryRow): VoterListEntry => ({
  id: row.id,
  electionId: row.election_id,
  memberId: row.member_id,
  status: row.status,
  createdAt: row.created_at,
});

export class D1VoterListRepository implements VoterListRepository {
  constructor(private readonly db: D1Database) {}

  async findById(id: string): Promise<VoterListEntry | null> {
    const row = await this.db.prepare('SELECT * FROM voter_list_entries WHERE id = ?').bind(id).first<EntryRow>();

    return row ? toEntry(row) : null;
  }

  async list(electionId: string, page: PageRequest, search?: string): Promise<Page<VoterListMember>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare(
        `SELECT v.*, m.full_name, m.email, m.phone, m.external_ref
           FROM voter_list_entries v
           JOIN members m ON m.id = v.member_id
          WHERE v.election_id = ?1 AND v.status = 'listed' AND (?2 IS NULL OR v.id > ?2)
            AND (?4 IS NULL OR m.full_name LIKE ?4 ESCAPE '\\' OR m.email LIKE ?4 ESCAPE '\\'
                 OR m.phone LIKE ?4 ESCAPE '\\' OR m.external_ref LIKE ?4 ESCAPE '\\')
          ORDER BY v.id
          LIMIT ?3`,
      )
      .bind(electionId, cursor, limit, search ? likePattern(search) : null)
      .all<ListedRow>();

    return Pagination.fromRows(
      results.map((row) => ({
        ...toEntry(row),
        member: { fullName: row.full_name, email: row.email, phone: row.phone, externalRef: row.external_ref },
      })),
      page,
    );
  }

  async countListed(electionId: string): Promise<number> {
    const row = await this.db
      .prepare("SELECT COUNT(*) AS total FROM voter_list_entries WHERE election_id = ? AND status = 'listed'")
      .bind(electionId)
      .first<{ total: number }>();

    return row?.total ?? 0;
  }

  async addMembers(
    electionId: string,
    workspaceId: string,
    entries: Array<{ id: string; memberId: string }>,
    now: string,
  ): Promise<number> {
    const result = await this.db
      .prepare(
        `INSERT INTO voter_list_entries (id, election_id, member_id, status, created_at)
         SELECT json_extract(j.value, '$.id'), ?1, m.id, 'listed', ?3
           FROM json_each(?2) j
           JOIN members m ON m.id = json_extract(j.value, '$.memberId') AND m.workspace_id = ?4
          WHERE m.mock_election_id IS NULL OR m.mock_election_id = ?1
         ON CONFLICT (election_id, member_id) DO UPDATE SET status = 'listed'
          WHERE voter_list_entries.status = 'removed'`,
      )
      .bind(electionId, JSON.stringify(entries), now, workspaceId)
      .run();

    return result.meta.changes;
  }

  async remove(id: string): Promise<void> {
    await this.db.prepare("UPDATE voter_list_entries SET status = 'removed' WHERE id = ?").bind(id).run();
  }
}
