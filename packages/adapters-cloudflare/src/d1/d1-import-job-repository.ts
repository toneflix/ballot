import type { ImportFormat, ImportJob, ImportJobRepository, ImportStatus, Page, PageRequest } from '@ballot/app';
import { Pagination } from '@ballot/app';
import { pageBinds, parseJson } from './rows';

interface ImportJobRow {
  id: string;
  workspace_id: string;
  election_id: string | null;
  file_key: string;
  file_name: string;
  format: ImportFormat;
  sheet: string | null;
  mapping: string | null;
  status: ImportStatus;
  total_rows: number;
  staged_rows: number;
  committed_rows: number;
  new_rows: number;
  update_rows: number;
  duplicate_rows: number;
  invalid_rows: number;
  flagged_rows: number;
  error: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

const toJob = (row: ImportJobRow): ImportJob => ({
  id: row.id,
  workspaceId: row.workspace_id,
  electionId: row.election_id,
  fileKey: row.file_key,
  fileName: row.file_name,
  format: row.format,
  sheet: row.sheet,
  mapping: parseJson(row.mapping, null),
  status: row.status,
  totalRows: row.total_rows,
  stagedRows: row.staged_rows,
  committedRows: row.committed_rows,
  counts: {
    new: row.new_rows,
    update: row.update_rows,
    duplicate: row.duplicate_rows,
    invalid: row.invalid_rows,
    flagged: row.flagged_rows,
  },
  error: row.error,
  createdBy: row.created_by,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** Job fields a status change may set, and their columns. */
const TRANSITION_COLUMNS = {
  status: 'status',
  mapping: 'mapping',
  sheet: 'sheet',
  totalRows: 'total_rows',
  stagedRows: 'staged_rows',
  error: 'error',
  updatedAt: 'updated_at',
} as const;

export class D1ImportJobRepository implements ImportJobRepository {
  constructor(private readonly db: D1Database) {}

  async findById(id: string): Promise<ImportJob | null> {
    const row = await this.db.prepare('SELECT * FROM import_jobs WHERE id = ?').bind(id).first<ImportJobRow>();

    return row ? toJob(row) : null;
  }

  async list(workspaceId: string, page: PageRequest): Promise<Page<ImportJob>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare(
        `SELECT * FROM import_jobs
          WHERE workspace_id = ?1 AND (?2 IS NULL OR id < ?2)
          ORDER BY id DESC
          LIMIT ?3`,
      )
      .bind(workspaceId, cursor, limit)
      .all<ImportJobRow>();

    return Pagination.fromRows(results.map(toJob), page);
  }

  async create(job: ImportJob): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO import_jobs (id, workspace_id, election_id, file_key, file_name, format, sheet, mapping, status,
                                  total_rows, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        job.id,
        job.workspaceId,
        job.electionId,
        job.fileKey,
        job.fileName,
        job.format,
        job.sheet,
        job.mapping ? JSON.stringify(job.mapping) : null,
        job.status,
        job.totalRows,
        job.createdBy,
        job.createdAt,
        job.updatedAt,
      )
      .run();
  }

  async update(job: ImportJob): Promise<void> {
    await this.transition(job.id, job.status, {
      mapping: job.mapping,
      sheet: job.sheet,
      totalRows: job.totalRows,
      error: job.error,
      updatedAt: job.updatedAt,
    });
  }

  async transition(id: string, from: ImportStatus, changes: Partial<ImportJob>): Promise<boolean> {
    const fields = (Object.keys(TRANSITION_COLUMNS) as Array<keyof typeof TRANSITION_COLUMNS>).filter(
      (field) => changes[field] !== undefined,
    );
    if (fields.length === 0) {
      return true;
    }

    const values = fields.map((field) => {
      const value = changes[field];

      return field === 'mapping' && value !== null ? JSON.stringify(value) : (value ?? null);
    });
    const result = await this.db
      .prepare(
        `UPDATE import_jobs SET ${fields.map((field) => `${TRANSITION_COLUMNS[field]} = ?`).join(', ')}
          WHERE id = ? AND status = ?`,
      )
      .bind(...values, id, from)
      .run();

    return result.meta.changes === 1;
  }
}
