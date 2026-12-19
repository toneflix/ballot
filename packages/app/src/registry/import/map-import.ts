import type { User } from '../../shared/entities';
import { ConflictError, InvalidInputError } from '../../shared/errors';
import type { Clock } from '../../shared/ports';
import type { ImportJobRepository, ImportQueue } from '../ports';
import type { ColumnMapper } from './column-mapper';
import type { ImportJob, ImportMapping } from './entities';
import type { ImportAccess } from './import-access';
import type { ImportSource } from './import-source';
import type { MappingPresets } from './mapping-presets';

/** Saves the column mapping and queues the file to be checked row by row. */
export class MapImport {
  constructor(
    private readonly importAccess: ImportAccess,
    private readonly jobs: ImportJobRepository,
    private readonly source: ImportSource,
    private readonly mapper: ColumnMapper,
    private readonly presets: MappingPresets,
    private readonly queue: ImportQueue,
    private readonly clock: Clock,
  ) {}

  async execute(
    user: User,
    jobId: string,
    input: { mapping: ImportMapping; sheet?: string | null },
  ): Promise<ImportJob> {
    const job = await this.importAccess.find(user, jobId);
    if (job.status !== 'mapping') {
      throw new InvalidInputError('This import has already been mapped.');
    }

    const table = await this.source.read(job, input.sheet);
    const mapping = this.mapper.validate(table.headers, input.mapping);
    const now = this.clock.now().toISOString();
    const changes = { mapping, sheet: table.sheet, totalRows: table.rows.length, status: 'staging' as const };

    if (!(await this.jobs.transition(job.id, 'mapping', { ...changes, updatedAt: now }))) {
      throw new ConflictError('This import was changed by someone else. Reload it.');
    }
    try {
      await this.queue.send({ jobId: job.id, phase: 'stage', offset: 0 });
    } catch (error) {
      await this.jobs.transition(job.id, 'staging', { status: 'mapping', updatedAt: now });
      throw error;
    }
    await this.presets.save(job.workspaceId, { headers: table.headers, mapping }, now);

    return { ...job, ...changes, updatedAt: now };
  }
}
