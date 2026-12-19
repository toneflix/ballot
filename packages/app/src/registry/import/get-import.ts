import type { AccessControl } from '../../access/access-control';
import { Scopes } from '../../access/rbac';
import type { User } from '../../shared/entities';
import type { ColumnMapper } from './column-mapper';
import type { ImportJob, ImportMapping } from './entities';
import type { ImportAccess } from './import-access';
import type { ImportSource } from './import-source';
import type { MappingPresets } from './mapping-presets';

export interface ImportPreview {
  headers: string[];
  rows: Array<{ number: number; cells: string[] }>;
  sheets: string[];
  sheet: string | null;
  suggested: ImportMapping;
}

export interface ImportView {
  job: ImportJob;
  /** The first rows and a suggested mapping, while the job waits for its mapping. */
  preview: ImportPreview | null;
}

/** An import job; while it waits for a mapping, also its first rows and a suggested mapping. */
export class GetImport {
  static readonly PREVIEW_ROWS = 20;

  constructor(
    private readonly importAccess: ImportAccess,
    private readonly source: ImportSource,
    private readonly mapper: ColumnMapper,
    private readonly presets: MappingPresets,
    private readonly access: AccessControl,
  ) {}

  async execute(user: User, jobId: string, sheet?: string | null): Promise<ImportView> {
    const job = await this.importAccess.find(user, jobId, 'read_import_status');
    const canRun = await this.access.can(user, 'run_imports', Scopes.workspace(job.workspaceId));
    if (job.status !== 'mapping' || !canRun) {
      return { job, preview: null };
    }

    const table = await this.source.read(job, sheet);
    const saved = await this.presets.find(job.workspaceId);

    return {
      job,
      preview: {
        headers: table.headers,
        rows: table.rows.slice(0, GetImport.PREVIEW_ROWS),
        sheets: table.sheets,
        sheet: table.sheet,
        suggested: this.mapper.suggest(table.headers, saved?.mapping ?? null, saved?.headers),
      },
    };
  }
}
