import { InvalidInputError } from '../../shared/errors';
import type { FileStore } from '../../shared/ports';
import { ImportFile } from '../parsers/import-file';
import type { Table } from '../parsers/table';
import type { ImportJob } from './entities';

/** Reads an import job's stored file back into a table. */
export class ImportSource {
  constructor(private readonly files: FileStore) {}

  async read(job: Pick<ImportJob, 'fileKey' | 'format' | 'sheet'>, sheet?: string | null): Promise<Table> {
    const file = await this.files.get(job.fileKey);
    if (!file) {
      throw new InvalidInputError('The uploaded file is no longer available. Upload it again.');
    }

    const bytes = new Uint8Array(await new Response(file.body).arrayBuffer());

    return ImportFile.read(job.format, bytes, sheet ?? job.sheet);
  }

  /** Deletes the stored file once its rows are committed or the import is cancelled. */
  discard(job: Pick<ImportJob, 'fileKey'>): Promise<void> {
    return this.files.delete(job.fileKey);
  }
}
