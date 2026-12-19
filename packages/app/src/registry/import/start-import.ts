import type { AccessControl } from '../../access/access-control';
import { Scopes } from '../../access/rbac';
import type { ElectionFinder } from '../../elections/election-finder';
import type { ElectionRulebook } from '../../elections/ports';
import type { User } from '../../shared/entities';
import { InvalidInputError } from '../../shared/errors';
import type { AuditTrail, Clock, FileStore, IdGenerator } from '../../shared/ports';
import type { GetWorkspace } from '../../workspaces/get-workspace';
import { ImportFile } from '../parsers/import-file';
import type { ImportJobRepository } from '../ports';
import type { ImportJob } from './entities';

export interface StartImportInput {
  fileName: string;
  bytes: Uint8Array;
  electionId?: string | null | undefined;
}

const CONTENT_TYPES = { csv: 'text/csv', vcf: 'text/vcard', xlsx: 'application/octet-stream' } as const;

/** Stores an uploaded member list and opens an import job waiting for its column mapping. */
export class StartImport {
  constructor(
    private readonly getWorkspace: GetWorkspace,
    private readonly elections: ElectionFinder,
    private readonly rulebook: ElectionRulebook,
    private readonly jobs: ImportJobRepository,
    private readonly files: FileStore,
    private readonly access: AccessControl,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(user: User, workspaceIdOrSlug: string, input: StartImportInput): Promise<ImportJob> {
    const { workspace } = await this.getWorkspace.execute(user, workspaceIdOrSlug);
    await this.access.ensure(user, 'run_imports', Scopes.workspace(workspace.id));

    if (input.electionId) {
      const election = await this.elections.find(user, input.electionId, 'edit_voter_list');
      if (election.workspaceId !== workspace.id || !this.rulebook.rules(election.status).voter_list_editable) {
        throw new InvalidInputError('That election’s voter list is locked.');
      }
    }
    if (input.bytes.byteLength === 0 || input.bytes.byteLength > ImportFile.MAX_BYTES) {
      throw new InvalidInputError('Files can be up to 5 MB.');
    }

    const format = ImportFile.format(input.fileName, input.bytes);
    const table = ImportFile.read(format, input.bytes);
    if (table.rows.length === 0) {
      throw new InvalidInputError('The file has a header row but no members.');
    }

    const id = this.ids.next();
    const fileName = input.fileName.replace(/[^\w .()-]/g, '_').slice(-120) || `members.${format}`;
    const now = this.clock.now().toISOString();
    const job: ImportJob = {
      id,
      workspaceId: workspace.id,
      electionId: input.electionId ?? null,
      fileKey: `imports/${id}/source.${format}`,
      fileName,
      format,
      sheet: table.sheet,
      mapping: null,
      status: 'mapping',
      totalRows: table.rows.length,
      stagedRows: 0,
      committedRows: 0,
      counts: { new: 0, update: 0, duplicate: 0, invalid: 0, flagged: 0 },
      error: null,
      createdBy: user.id,
      createdAt: now,
      updatedAt: now,
    };

    await this.files.put(job.fileKey, { body: input.bytes.slice().buffer, contentType: CONTENT_TYPES[format] });
    await this.jobs.create(job);
    await this.audit.record({
      actorId: user.id,
      workspaceId: workspace.id,
      action: 'import.started',
      targetType: 'import_job',
      targetId: job.id,
      payload: { file_name: fileName, format, rows: job.totalRows, election_id: job.electionId },
    });

    return job;
  }
}
