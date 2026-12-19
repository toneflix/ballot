import type { IdReview, IdReviewRepository, IdReviewStatus, IdReviewView, Page, PageRequest } from '@ballot/app';
import { Pagination } from '@ballot/app';
import { pageBinds } from '../rows';

interface ReviewRow {
  id: string;
  election_id: string;
  entry_id: string | null;
  full_name: string;
  member_ref: string | null;
  contact: string | null;
  photo_key: string;
  token_hash: string;
  status: IdReviewStatus;
  claimed_at: string | null;
  note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

interface ReviewViewRow extends ReviewRow {
  matched_name: string | null;
  matched_ref: string | null;
  matched_email: string | null;
  matched_phone: string | null;
}

const toReview = (row: ReviewRow): IdReview => ({
  id: row.id,
  electionId: row.election_id,
  entryId: row.entry_id,
  fullName: row.full_name,
  memberRef: row.member_ref,
  contact: row.contact,
  photoKey: row.photo_key,
  tokenHash: row.token_hash,
  status: row.status,
  claimedAt: row.claimed_at,
  note: row.note,
  reviewedBy: row.reviewed_by,
  reviewedAt: row.reviewed_at,
  createdAt: row.created_at,
});

export class D1IdReviewRepository implements IdReviewRepository {
  constructor(private readonly db: D1Database) {}

  async create(review: IdReview): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO id_reviews (id, election_id, entry_id, full_name, member_ref, contact, photo_key, token_hash, status, note, reviewed_by, reviewed_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        review.id,
        review.electionId,
        review.entryId,
        review.fullName,
        review.memberRef,
        review.contact,
        review.photoKey,
        review.tokenHash,
        review.status,
        review.note,
        review.reviewedBy,
        review.reviewedAt,
        review.createdAt,
      )
      .run();
  }

  async findById(id: string): Promise<IdReview | null> {
    const row = await this.db.prepare('SELECT * FROM id_reviews WHERE id = ?').bind(id).first<ReviewRow>();

    return row ? toReview(row) : null;
  }

  async findByTokenHash(tokenHash: string): Promise<IdReview | null> {
    const row = await this.db
      .prepare('SELECT * FROM id_reviews WHERE token_hash = ?')
      .bind(tokenHash)
      .first<ReviewRow>();

    return row ? toReview(row) : null;
  }

  async findPendingForEntry(entryId: string): Promise<IdReview | null> {
    const row = await this.db
      .prepare(`SELECT * FROM id_reviews WHERE entry_id = ? AND status = 'pending' LIMIT 1`)
      .bind(entryId)
      .first<ReviewRow>();

    return row ? toReview(row) : null;
  }

  async claim(id: string, at: string): Promise<boolean> {
    const result = await this.db
      .prepare(`UPDATE id_reviews SET claimed_at = ? WHERE id = ? AND status = 'approved' AND claimed_at IS NULL`)
      .bind(at, id)
      .run();

    return result.meta.changes === 1;
  }

  async list(electionId: string, status: IdReviewStatus, page: PageRequest): Promise<Page<IdReviewView>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare(
        `SELECT r.*, m.full_name AS matched_name, m.external_ref AS matched_ref, m.email AS matched_email, m.phone AS matched_phone
           FROM id_reviews r
           LEFT JOIN voter_list_entries e ON e.id = r.entry_id
           LEFT JOIN members m ON m.id = e.member_id
          WHERE r.election_id = ?1 AND r.status = ?2 AND (?3 IS NULL OR r.id > ?3)
          ORDER BY r.id
          LIMIT ?4`,
      )
      .bind(electionId, status, cursor, limit)
      .all<ReviewViewRow>();

    return Pagination.fromRows(
      results.map((row) => ({
        ...toReview(row),
        matchedName: row.matched_name,
        matchedRef: row.matched_ref,
        matchedHasEmail: row.matched_email !== null,
        matchedHasPhone: row.matched_phone !== null,
      })),
      page,
    );
  }

  async decide(
    id: string,
    decision: { status: 'approved' | 'rejected'; note: string | null; reviewedBy: string; reviewedAt: string },
  ): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE id_reviews SET status = ?, note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ? AND status = 'pending'`,
      )
      .bind(decision.status, decision.note, decision.reviewedBy, decision.reviewedAt, id)
      .run();

    return result.meta.changes === 1;
  }

  async countPending(electionId: string): Promise<number> {
    const row = await this.db
      .prepare(`SELECT COUNT(*) AS total FROM id_reviews WHERE election_id = ? AND status = 'pending'`)
      .bind(electionId)
      .first<{ total: number }>();

    return row?.total ?? 0;
  }
}
