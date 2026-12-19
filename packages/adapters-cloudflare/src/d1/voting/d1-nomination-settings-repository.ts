import type { NominationSettings, NominationSettingsRepository, WhoCanNominate } from '@ballot/app';
import { toBool } from '../rows';

interface SettingsRow {
  election_id: string;
  who: WhoCanNominate;
  seconders_required: number;
  per_person_per_office: number;
  allow_self: number;
  show_public: number;
  opens_at: string | null;
  closes_at: string | null;
  closed_at: string | null;
  updated_at: string;
}

export class D1NominationSettingsRepository implements NominationSettingsRepository {
  constructor(private readonly db: D1Database) {}

  async find(electionId: string): Promise<NominationSettings | null> {
    const row = await this.db
      .prepare('SELECT * FROM nomination_settings WHERE election_id = ?')
      .bind(electionId)
      .first<SettingsRow>();

    return row
      ? {
          electionId: row.election_id,
          who: row.who,
          secondersRequired: row.seconders_required,
          perPersonPerOffice: row.per_person_per_office,
          allowSelf: toBool(row.allow_self),
          showPublic: toBool(row.show_public),
          opensAt: row.opens_at,
          closesAt: row.closes_at,
          closedAt: row.closed_at,
          updatedAt: row.updated_at,
        }
      : null;
  }

  async save(settings: NominationSettings, updatedBy: string): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO nomination_settings
           (election_id, who, seconders_required, per_person_per_office, allow_self, show_public, opens_at, closes_at, closed_at, updated_by, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
         ON CONFLICT (election_id) DO UPDATE SET
           who = ?2, seconders_required = ?3, per_person_per_office = ?4, allow_self = ?5, show_public = ?6,
           opens_at = ?7, closes_at = ?8, updated_by = ?10, updated_at = ?11`,
      )
      .bind(
        settings.electionId,
        settings.who,
        settings.secondersRequired,
        settings.perPersonPerOffice,
        settings.allowSelf ? 1 : 0,
        settings.showPublic ? 1 : 0,
        settings.opensAt,
        settings.closesAt,
        settings.closedAt,
        updatedBy,
        settings.updatedAt,
      )
      .run();
  }

  async markClosed(electionId: string, at: string): Promise<void> {
    await this.db
      .prepare('UPDATE nomination_settings SET closed_at = ? WHERE election_id = ? AND closed_at IS NULL')
      .bind(at, electionId)
      .run();
  }
}
