import type { KeyMatch, MatchKeys, Member, MemberRepository, Page, PageRequest, RegistrySummary } from '@ballot/app';
import { Pagination } from '@ballot/app';
import { likePattern, pageBinds, parseJson, toBool } from './rows';

export interface MemberRow {
  id: string;
  workspace_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  external_ref: string | null;
  attributes: string | null;
  sample: number;
  created_at: string;
  updated_at: string | null;
}

export const toMember = (row: MemberRow): Member => ({
  id: row.id,
  workspaceId: row.workspace_id,
  fullName: row.full_name,
  email: row.email,
  phone: row.phone,
  externalRef: row.external_ref,
  attributes: parseJson(row.attributes, {}),
  sample: toBool(row.sample),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export class D1MemberRepository implements MemberRepository {
  constructor(private readonly db: D1Database) {}

  async findById(id: string): Promise<Member | null> {
    const row = await this.db.prepare('SELECT * FROM members WHERE id = ?').bind(id).first<MemberRow>();

    return row ? toMember(row) : null;
  }

  async list(workspaceId: string, page: PageRequest, search?: string): Promise<Page<Member>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare(
        `SELECT * FROM members
          WHERE workspace_id = ?1 AND mock_election_id IS NULL AND (?2 IS NULL OR id > ?2)
            AND (?4 IS NULL OR full_name LIKE ?4 ESCAPE '\\' OR email LIKE ?4 ESCAPE '\\'
                 OR phone LIKE ?4 ESCAPE '\\' OR external_ref LIKE ?4 ESCAPE '\\')
          ORDER BY id
          LIMIT ?3`,
      )
      .bind(workspaceId, cursor, limit, search ? likePattern(search) : null)
      .all<MemberRow>();

    return Pagination.fromRows(results.map(toMember), page);
  }

  async matchesByKey(workspaceId: string, keys: MatchKeys): Promise<KeyMatch[]> {
    if (keys.emails.length + keys.phones.length + keys.externalRefs.length === 0) {
      return [];
    }

    const holders = (kind: keyof MatchKeys, column: string, bind: string) =>
      `SELECT '${kind}' AS kind, ${column} AS value, id,
              ROW_NUMBER() OVER (PARTITION BY ${column} ORDER BY id) AS n
         FROM members
        WHERE workspace_id = ?1 AND mock_election_id IS NULL AND ${column} IN (SELECT value FROM json_each(${bind}))`;
    const { results } = await this.db
      .prepare(
        `SELECT kind, value, id FROM (
           ${holders('emails', 'email', '?2')}
           UNION ALL ${holders('phones', 'phone', '?3')}
           UNION ALL ${holders('externalRefs', 'external_ref', '?4')}
         ) WHERE n <= 2`,
      )
      .bind(workspaceId, JSON.stringify(keys.emails), JSON.stringify(keys.phones), JSON.stringify(keys.externalRefs))
      .all<{ kind: keyof MatchKeys; value: string; id: string }>();

    return results.map((row) => ({ kind: row.kind, value: row.value, memberId: row.id }));
  }

  async create(member: Member): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO members (id, workspace_id, full_name, email, phone, external_ref, attributes, sample, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        member.id,
        member.workspaceId,
        member.fullName,
        member.email,
        member.phone,
        member.externalRef,
        JSON.stringify(member.attributes),
        member.sample ? 1 : 0,
        member.createdAt,
        member.updatedAt,
      )
      .run();
  }

  async update(member: Member): Promise<void> {
    await this.db
      .prepare(
        `UPDATE members SET full_name = ?, email = ?, phone = ?, external_ref = ?, attributes = ?, updated_at = ?
          WHERE id = ?`,
      )
      .bind(
        member.fullName,
        member.email,
        member.phone,
        member.externalRef,
        JSON.stringify(member.attributes),
        member.updatedAt,
        member.id,
      )
      .run();
  }

  async summary(workspaceId: string): Promise<RegistrySummary> {
    const row = await this.db
      .prepare(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN email IS NOT NULL THEN 1 ELSE 0 END), 0) AS reachable_by_email,
                COALESCE(SUM(CASE WHEN email IS NULL AND phone IS NOT NULL THEN 1 ELSE 0 END), 0) AS phone_only,
                COALESCE(SUM(CASE WHEN email IS NULL AND phone IS NULL THEN 1 ELSE 0 END), 0) AS no_contact
           FROM members
          WHERE workspace_id = ? AND mock_election_id IS NULL`,
      )
      .bind(workspaceId)
      .first<{ total: number; reachable_by_email: number; phone_only: number; no_contact: number }>();

    return {
      total: row?.total ?? 0,
      reachableByEmail: row?.reachable_by_email ?? 0,
      phoneOnly: row?.phone_only ?? 0,
      noContact: row?.no_contact ?? 0,
    };
  }
}
