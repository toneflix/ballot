import type { ElectionStatus, MockElectionPlan, MockElectionRepository, MockStage } from '@ballot/app';
import { ResetSql } from '../resets/reset-sql';

const WAITING = `FROM voter_list_entries v
  JOIN members m ON m.id = v.member_id AND m.mock_election_id = v.election_id AND m.sample = 1
 WHERE v.election_id = ?1 AND v.status = 'listed'
   AND NOT EXISTS (SELECT 1 FROM accreditations a WHERE a.entry_id = v.id)`;

export class D1MockElectionRepository implements MockElectionRepository {
  constructor(private readonly db: D1Database) {}

  async create({ election, offices, candidates, voters, umpire }: MockElectionPlan): Promise<void> {
    await this.db.batch([
      this.db
        .prepare(
          'INSERT INTO elections (id, workspace_id, slug, title, status, sample, mock, created_at) VALUES (?, ?, ?, ?, ?, 0, 1, ?)',
        )
        .bind(election.id, election.workspaceId, election.slug, election.title, election.status, election.createdAt),
      this.db
        .prepare(
          `INSERT INTO offices (id, election_id, title, seats, allow_abstain, position, created_at)
           SELECT json_extract(j.value, '$.id'), ?1, json_extract(j.value, '$.title'), json_extract(j.value, '$.seats'),
                  json_extract(j.value, '$.allowAbstain'), json_extract(j.value, '$.position'), ?3
             FROM json_each(?2) j`,
        )
        .bind(election.id, JSON.stringify(offices), election.createdAt),
      this.db
        .prepare(
          `INSERT INTO candidates (id, election_id, office_id, name, statement, position, created_at)
           SELECT json_extract(j.value, '$.id'), ?1, json_extract(j.value, '$.officeId'), json_extract(j.value, '$.name'),
                  json_extract(j.value, '$.statement'), json_extract(j.value, '$.position'), ?3
             FROM json_each(?2) j`,
        )
        .bind(election.id, JSON.stringify(candidates), election.createdAt),
      this.db
        .prepare(
          `INSERT INTO members (id, workspace_id, full_name, email, sample, mock_election_id, created_at)
           SELECT json_extract(j.value, '$.memberId'), ?4, json_extract(j.value, '$.fullName'),
                  json_extract(j.value, '$.email'), json_extract(j.value, '$.simulated'), ?1, ?3
             FROM json_each(?2) j`,
        )
        .bind(election.id, JSON.stringify(voters), election.createdAt, election.workspaceId),
      this.db
        .prepare(
          `INSERT INTO voter_list_entries (id, election_id, member_id, status, created_at)
           SELECT json_extract(j.value, '$.entryId'), ?1, json_extract(j.value, '$.memberId'), 'listed', ?3
             FROM json_each(?2) j`,
        )
        .bind(election.id, JSON.stringify(voters), election.createdAt),
      this.db
        .prepare(
          `INSERT INTO role_assignments (id, user_id, role, scope_type, scope_id, granted_by, created_at)
           VALUES (?1, ?2, 'umpire', 'election', ?3, ?2, ?4)`,
        )
        .bind(umpire.assignmentId, umpire.userId, election.id, election.createdAt),
    ]);
  }

  async moveStage(electionId: string, from: ElectionStatus, to: MockStage): Promise<boolean> {
    const result = await this.db
      .prepare('UPDATE elections SET status = ?3 WHERE id = ?1 AND status = ?2 AND mock = 1')
      .bind(electionId, from, to)
      .run();

    return result.meta.changes === 1;
  }

  async nextSimulated(electionId: string, limit: number): Promise<string[]> {
    const { results } = await this.db
      .prepare(`SELECT v.id ${WAITING} ORDER BY v.id LIMIT ?2`)
      .bind(electionId, limit)
      .all<{ id: string }>();

    return results.map((row) => row.id);
  }

  async countSimulated(electionId: string): Promise<number> {
    const row = await this.db
      .prepare(`SELECT COUNT(*) AS total ${WAITING}`)
      .bind(electionId)
      .first<{ total: number }>();

    return row?.total ?? 0;
  }

  async accredit(electionId: string, entries: Array<{ id: string; entryId: string }>, now: string): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO accreditations (id, election_id, entry_id, method, verified_at)
         SELECT json_extract(j.value, '$.id'), ?1, json_extract(j.value, '$.entryId'), 'email_code', ?3
           FROM json_each(?2) j
          WHERE true
         ON CONFLICT (entry_id) DO NOTHING`,
      )
      .bind(electionId, JSON.stringify(entries), now)
      .run();
  }

  async delete(electionId: string): Promise<void> {
    await this.db.batch(ResetSql.deleteElections('?1').map((sql) => this.db.prepare(sql).bind(electionId)));
  }
}
