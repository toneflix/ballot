import type { CodeChannel, OtpChallenge, OtpChallengeRepository, PassPurpose } from '@ballot/app';

interface ChallengeRow {
  id: string;
  election_id: string;
  entry_id: string | null;
  contact_hash: string;
  purpose: PassPurpose;
  channel: CodeChannel;
  sent_to: string;
  code_hash: string;
  attempts: number;
  expires_at: string;
  verified_at: string | null;
  created_at: string;
}

export class D1OtpChallengeRepository implements OtpChallengeRepository {
  constructor(private readonly db: D1Database) {}

  async create(challenge: OtpChallenge): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO otp_challenges
           (id, election_id, entry_id, contact_hash, purpose, channel, sent_to, code_hash, attempts, expires_at, verified_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        challenge.id,
        challenge.electionId,
        challenge.entryId,
        challenge.contactHash,
        challenge.purpose,
        challenge.channel,
        challenge.sentTo,
        challenge.codeHash,
        challenge.attempts,
        challenge.expiresAt,
        challenge.verifiedAt,
        challenge.createdAt,
      )
      .run();
  }

  async findById(id: string): Promise<OtpChallenge | null> {
    const row = await this.db.prepare('SELECT * FROM otp_challenges WHERE id = ?').bind(id).first<ChallengeRow>();

    return row
      ? {
          id: row.id,
          electionId: row.election_id,
          entryId: row.entry_id,
          contactHash: row.contact_hash,
          purpose: row.purpose,
          channel: row.channel,
          sentTo: row.sent_to,
          codeHash: row.code_hash,
          attempts: row.attempts,
          expiresAt: row.expires_at,
          verifiedAt: row.verified_at,
          createdAt: row.created_at,
        }
      : null;
  }

  async recordAttempt(id: string, maxAttempts: number): Promise<boolean> {
    const result = await this.db
      .prepare(
        'UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ? AND attempts < ? AND verified_at IS NULL',
      )
      .bind(id, maxAttempts)
      .run();

    return result.meta.changes === 1;
  }

  async markVerified(id: string, at: string): Promise<boolean> {
    const result = await this.db
      .prepare('UPDATE otp_challenges SET verified_at = ? WHERE id = ? AND verified_at IS NULL')
      .bind(at, id)
      .run();

    return result.meta.changes === 1;
  }

  async countSentSince(contactHash: string, entryId: string | null, since: string): Promise<number> {
    const row = await this.db
      .prepare(
        'SELECT COUNT(*) AS total FROM otp_challenges WHERE (contact_hash = ?1 OR entry_id = ?2) AND created_at >= ?3',
      )
      .bind(contactHash, entryId, since)
      .first<{ total: number }>();

    return row?.total ?? 0;
  }

  async deleteExpired(before: string, limit: number): Promise<number> {
    const result = await this.db
      .prepare('DELETE FROM otp_challenges WHERE id IN (SELECT id FROM otp_challenges WHERE expires_at < ? LIMIT ?)')
      .bind(before, limit)
      .run();

    return result.meta.changes;
  }
}
