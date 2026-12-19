import type {
  AccreditationMethod,
  AccreditationPolicy,
  AccreditationPolicyRepository,
  IdentityCheck,
} from '@ballot/app';
import { toBool } from '../rows';

interface PolicyRow {
  election_id: string;
  methods: string;
  fallback: number;
  identity_check: IdentityCheck;
  starts_at: string | null;
  ends_at: string | null;
  updated_at: string;
}

export class D1AccreditationPolicyRepository implements AccreditationPolicyRepository {
  constructor(private readonly db: D1Database) {}

  async find(electionId: string): Promise<AccreditationPolicy | null> {
    const row = await this.db
      .prepare('SELECT * FROM accreditation_policies WHERE election_id = ?')
      .bind(electionId)
      .first<PolicyRow>();

    return row
      ? {
          electionId: row.election_id,
          methods: JSON.parse(row.methods) as AccreditationMethod[],
          fallback: toBool(row.fallback),
          identityCheck: row.identity_check,
          startsAt: row.starts_at,
          endsAt: row.ends_at,
          updatedAt: row.updated_at,
        }
      : null;
  }

  async save(policy: AccreditationPolicy, updatedBy: string): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO accreditation_policies (election_id, methods, fallback, identity_check, starts_at, ends_at, updated_by, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT (election_id) DO UPDATE SET
           methods = ?2, fallback = ?3, identity_check = ?4, starts_at = ?5, ends_at = ?6, updated_by = ?7, updated_at = ?8`,
      )
      .bind(
        policy.electionId,
        JSON.stringify(policy.methods),
        policy.fallback ? 1 : 0,
        policy.identityCheck,
        policy.startsAt,
        policy.endsAt,
        updatedBy,
        policy.updatedAt,
      )
      .run();
  }
}
