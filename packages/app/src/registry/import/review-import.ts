import type { ElectionRulebook } from '../../elections/ports';
import type { User } from '../../shared/entities';
import { ConflictError, InvalidInputError, NotFoundError } from '../../shared/errors';
import type { Page, PageRequest } from '../../shared/pagination';
import type { Clock, ElectionRepository, WorkspaceRepository } from '../../shared/ports';
import type { MemberInput } from '../entities';
import type { ImportJobRepository, ImportQueue, ImportRowRepository, MemberNormalizer } from '../ports';
import type { ImportJob, ImportResolution, ImportRow, ImportRowFilter } from './entities';
import type { ImportAccess } from './import-access';
import type { ImportSource } from './import-source';
import type { KeepBothPolicy } from './keep-both-policy';

export interface RowRevision {
  /** Corrected values; the row is cleaned and matched again. */
  fields?: MemberInput | undefined;
  resolution?: ImportResolution | null | undefined;
}

/** The review step: read the validation report, fix rows, pick what happens to duplicates, then commit or cancel. */
export class ReviewImport {
  /** A checking pass with no progress for this long is treated as stuck and may be cancelled. */
  private static readonly STUCK_AFTER_MS = 10 * 60 * 1000;

  constructor(
    private readonly importAccess: ImportAccess,
    private readonly jobs: ImportJobRepository,
    private readonly rows: ImportRowRepository,
    private readonly keepBoth: KeepBothPolicy,
    private readonly workspaces: WorkspaceRepository,
    private readonly elections: ElectionRepository,
    private readonly rulebook: ElectionRulebook,
    private readonly normalizer: MemberNormalizer,
    private readonly source: ImportSource,
    private readonly queue: ImportQueue,
    private readonly clock: Clock,
  ) {}

  async listRows(user: User, jobId: string, filter: ImportRowFilter, page: PageRequest): Promise<Page<ImportRow>> {
    const job = await this.importAccess.find(user, jobId);

    return this.rows.list(job.id, filter, page);
  }

  /**
   * Saves a decision on a duplicate, or corrected values. Corrected values change which rows match which,
   * so the whole file is checked again and the import returns to review when that finishes.
   */
  async revise(
    user: User,
    jobId: string,
    rowNumber: number,
    revision: RowRevision,
  ): Promise<{ row: ImportRow; job: ImportJob }> {
    const job = await this.inReview(user, jobId);
    const row = await this.rows.find(job.id, rowNumber);
    if (!row) {
      throw new NotFoundError('Row not found.');
    }

    if (revision.fields) {
      const revised = await this.cleaned(job, row, revision.fields);
      const rechecking = await this.start(
        job,
        'staging',
        { status: 'staging', stagedRows: 0 },
        async () => {
          await this.rows.update(revised);
        },
        async () => {
          await this.rows.update(row);
        },
      );

      return { row: revised, job: rechecking };
    }

    const revised = { ...row };
    if (revision.resolution !== undefined) {
      revised.resolution = await this.checkedResolution(job, revised, revision.resolution);
    }

    await this.rows.update(revised);
    await this.rows.refreshCounts(job.id);

    return { row: revised, job: (await this.jobs.findById(job.id)) ?? job };
  }

  async commit(user: User, jobId: string): Promise<ImportJob> {
    const job = await this.inReview(user, jobId);
    if (job.electionId) {
      const election = await this.elections.findById(job.electionId);
      if (!election || !this.rulebook.rules(election.status).voter_list_editable) {
        throw new InvalidInputError('The election’s voter list is locked, so these members cannot be added to it.');
      }
    }

    return this.start(job, 'committing', { status: 'committing' });
  }

  async cancel(user: User, jobId: string): Promise<void> {
    const job = await this.importAccess.find(user, jobId);
    const stuck =
      job.status === 'staging' &&
      this.clock.now().getTime() - new Date(job.updatedAt).getTime() > ReviewImport.STUCK_AFTER_MS;
    if (!stuck && !['mapping', 'review', 'failed'].includes(job.status)) {
      throw new InvalidInputError('Only an import that is not running can be cancelled.');
    }

    if (
      await this.jobs.transition(job.id, job.status, { status: 'cancelled', updatedAt: this.clock.now().toISOString() })
    ) {
      await this.source.discard(job);
    }
  }

  private async inReview(user: User, jobId: string): Promise<ImportJob> {
    const job = await this.importAccess.find(user, jobId);
    if (job.status !== 'review') {
      throw new InvalidInputError('This import is not waiting for review.');
    }

    return job;
  }

  /**
   * Moves the job out of review, applies `change` while no one else can, then queues the pass from row 0.
   * If the queue refuses, `undo` reverts the change and the job returns to review.
   */
  private async start(
    job: ImportJob,
    status: 'staging' | 'committing',
    changes: Partial<ImportJob>,
    change: () => Promise<void> = async () => {},
    undo: () => Promise<void> = async () => {},
  ): Promise<ImportJob> {
    const now = this.clock.now().toISOString();
    if (!(await this.jobs.transition(job.id, 'review', { ...changes, updatedAt: now }))) {
      throw new ConflictError('This import was changed by someone else. Reload it.');
    }

    await change();
    try {
      await this.queue.send({ jobId: job.id, phase: status === 'staging' ? 'stage' : 'commit', offset: 0 });
    } catch (error) {
      await undo();
      await this.jobs.transition(job.id, status, { status: 'review', updatedAt: now });
      throw error;
    }

    return { ...job, ...changes, status, updatedAt: now };
  }

  /** The row with its corrected values cleaned; its classification is settled by the re-check. */
  private async cleaned(job: ImportJob, row: ImportRow, fields: MemberInput): Promise<ImportRow> {
    const workspace = await this.workspaces.findById(job.workspaceId);
    const [record] = this.normalizer.normalize(workspace?.phoneRegion ?? '', [fields]);
    if (!record) {
      throw new Error('The domain core returned no record.');
    }

    return {
      ...row,
      input: fields,
      fullName: record.full_name,
      email: record.email,
      phone: record.phone,
      externalRef: record.external_ref,
      attributes: record.attributes,
      issues: record.issues,
      status: record.valid ? 'new' : 'invalid',
      matchMemberId: null,
      matchRowNumber: null,
      resolution: null,
    };
  }

  /** Keeping both is refused when it would give two members the same member number or a registry twin. */
  private async checkedResolution(
    job: ImportJob,
    row: ImportRow,
    resolution: ImportResolution | null,
  ): Promise<ImportResolution | null> {
    if (row.status !== 'duplicate') {
      throw new InvalidInputError('Only duplicate rows need a decision.');
    }
    if (resolution !== 'keep_both') {
      return resolution;
    }

    if (!(await this.keepBoth.allowed(job.id, [row])).has(row.position)) {
      throw new InvalidInputError('This row shares a member number or matches a registry member, so merge or skip it.');
    }

    return resolution;
  }
}
