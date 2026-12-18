import type { CandidateWriter, IdGenerator } from '@ballot/app';

/** Adds approved nominees to the candidates table, after the office's current last candidate, once per member. */
export class D1CandidateWriter implements CandidateWriter {
  constructor(
    private readonly db: D1Database,
    private readonly ids: IdGenerator,
    private readonly clock: { now(): Date },
  ) {}

  async add(candidate: {
    electionId: string;
    officeId: string;
    memberId: string;
    name: string;
    photoKey: string | null;
    statement: string | null;
  }): Promise<string> {
    const id = this.ids.next();

    await this.db
      .prepare(
        `INSERT INTO candidates (id, election_id, office_id, member_id, name, photo_key, statement, position, created_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, (SELECT COALESCE(MAX(position), -1) + 1 FROM candidates WHERE office_id = ?3), ?8
          WHERE NOT EXISTS (SELECT 1 FROM candidates WHERE office_id = ?3 AND member_id = ?4)`,
      )
      .bind(
        id,
        candidate.electionId,
        candidate.officeId,
        candidate.memberId,
        candidate.name,
        candidate.photoKey,
        candidate.statement,
        this.clock.now().toISOString(),
      )
      .run();

    const row = await this.db
      .prepare('SELECT id FROM candidates WHERE office_id = ? AND member_id = ? ORDER BY created_at LIMIT 1')
      .bind(candidate.officeId, candidate.memberId)
      .first<{ id: string }>();

    return row?.id ?? id;
  }
}
