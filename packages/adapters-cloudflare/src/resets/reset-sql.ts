/**
 * The SQL behind every reset, shared by the API and the deploy script. Statements run in order in one
 * transaction. `?1` is the election or workspace id; the system reset takes no binds.
 */
export class ResetSql {
  private static readonly ALL_ELECTIONS = 'SELECT id FROM elections';
  private static readonly WORKSPACE_ELECTIONS = 'SELECT id FROM elections WHERE workspace_id = ?1';

  /** Children first, so no delete has to cascade through an unindexed reference. */
  private static readonly ACTIVITY = [
    'result_signatures',
    'otp_challenges',
    'voter_passes',
    'accreditations',
    'id_reviews',
  ];

  static election(): string[] {
    const one = '?1';
    const nominated = `SELECT candidate_id FROM nominations WHERE election_id = ?1 AND candidate_id IS NOT NULL`;

    return [
      ...ResetSql.queueActivityFiles(one),
      ResetSql.queue('files', "'candidates/' || id || '/'", `candidates WHERE id IN (${nominated})`),
      `DELETE FROM candidates WHERE id IN (${nominated})`,
      ...ResetSql.deleteActivity(one),
      'UPDATE nomination_settings SET closed_at = NULL WHERE election_id = ?1',
      `UPDATE elections
          SET status = 'draft', closed_at = NULL, published_at = NULL, final_sequence = NULL, close_failed_at = NULL
        WHERE id = ?1`,
    ];
  }

  static workspace(): string[] {
    const jobs = 'SELECT id FROM import_jobs WHERE workspace_id = ?1';

    return [
      ResetSql.queue('files', "'imports/' || id || '/'", 'import_jobs WHERE workspace_id = ?1'),
      `DELETE FROM import_rows WHERE job_id IN (${jobs})`,
      'DELETE FROM import_jobs WHERE workspace_id = ?1',
      'DELETE FROM import_mapping_presets WHERE workspace_id = ?1',
      ...ResetSql.deleteElections(ResetSql.WORKSPACE_ELECTIONS),
      'DELETE FROM members WHERE workspace_id = ?1',
    ];
  }

  static system(): string[] {
    return [
      ResetSql.queue('files', "'imports/' || id || '/'", 'import_jobs WHERE true'),
      ResetSql.queue('files', "'workspaces/' || id || '/'", 'workspaces WHERE true'),
      'DELETE FROM import_rows',
      'DELETE FROM import_jobs',
      'DELETE FROM import_mapping_presets',
      ...ResetSql.deleteElections(ResetSql.ALL_ELECTIONS),
      'DELETE FROM members',
      "DELETE FROM role_assignments WHERE scope_type <> 'system'",
      "DELETE FROM custom_roles WHERE scope_type <> 'system'",
      'DELETE FROM workspaces',
      "DELETE FROM users WHERE id NOT IN (SELECT user_id FROM role_assignments WHERE scope_type = 'system')",
      'DELETE FROM audit_events',
    ];
  }

  /** Removes elections with everything under them, their roles, and queues their boxes and files. */
  static deleteElections(elections: string): string[] {
    return [
      ResetSql.queue('ballot_box', 'id', `elections WHERE id IN (${elections})`),
      ResetSql.queue('files', "'elections/' || id || '/'", `elections WHERE id IN (${elections})`),
      ResetSql.queue(
        'files',
        "'candidates/' || id || '/'",
        `candidates WHERE photo_key IS NOT NULL AND election_id IN (${elections})`,
      ),
      ...ResetSql.queueActivityFiles(elections),
      ...ResetSql.deleteActivity(elections),
      `DELETE FROM candidates WHERE election_id IN (${elections})`,
      `DELETE FROM offices WHERE election_id IN (${elections})`,
      `DELETE FROM voter_list_entries WHERE election_id IN (${elections})`,
      `DELETE FROM role_assignments WHERE scope_type = 'election' AND scope_id IN (${elections})`,
      `DELETE FROM elections WHERE id IN (${elections})`,
    ];
  }

  private static queueActivityFiles(elections: string): string[] {
    return [
      ResetSql.queue('files', 'photo_key', `id_reviews WHERE election_id IN (${elections})`),
      ResetSql.queue('files', 'photo_key', `nominations WHERE photo_key IS NOT NULL AND election_id IN (${elections})`),
    ];
  }

  private static deleteActivity(elections: string): string[] {
    return [
      `DELETE FROM nomination_seconds
        WHERE nomination_id IN (SELECT id FROM nominations WHERE election_id IN (${elections}))`,
      `DELETE FROM nominations WHERE election_id IN (${elections})`,
      ...ResetSql.ACTIVITY.map((table) => `DELETE FROM ${table} WHERE election_id IN (${elections})`),
    ];
  }

  private static queue(kind: 'ballot_box' | 'files', target: string, from: string): string {
    return `INSERT INTO storage_cleanups (kind, target) SELECT '${kind}', ${target} FROM ${from} ON CONFLICT DO NOTHING`;
  }
}
