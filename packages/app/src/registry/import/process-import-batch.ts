import type { ElectionRulebook } from '../../elections/ports';
import type { AuditTrail, Clock, ElectionRepository, IdGenerator, WorkspaceRepository } from '../../shared/ports';
import type { MemberRecord } from '../entities';
import type { TableRow } from '../parsers/table';
import type {
  ImportJobRepository,
  ImportQueue,
  ImportQueueMessage,
  ImportRowRepository,
  MemberNormalizer,
  MemberRepository,
} from '../ports';
import type { ColumnMapper } from './column-mapper';
import type { ImportJob, ImportRow, RowCheck, StagedRow } from './entities';
import type { ImportSource } from './import-source';
import type { KeepBothPolicy } from './keep-both-policy';
import { RowClassifier } from './row-classifier';

/**
 * Runs one queued batch of an import: checking rows into staging, or committing staged rows.
 * Each batch advances a cursor on the job, so a redelivered or stale message does nothing.
 * The next batch is queued before the cursor moves, so a failure after a write does not strand the job.
 */
export class ProcessImportBatch {
  static readonly BATCH_SIZE = 500;

  /** Most file text checked in one batch, so a wide file stages fewer rows at a time. */
  static readonly MAX_BATCH_TEXT = 2 * 1024 * 1024;

  /** Holds the next batch back briefly so the current one has written its cursor first. */
  private static readonly NEXT_BATCH_DELAY_SECONDS = 2;

  /** How long a batch that arrived early keeps waiting for the one ahead of it while the job shows progress. */
  private static readonly WAIT_FOR_PROGRESS_MS = 10 * 60 * 1000;

  constructor(
    private readonly jobs: ImportJobRepository,
    private readonly rows: ImportRowRepository,
    private readonly members: MemberRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly elections: ElectionRepository,
    private readonly rulebook: ElectionRulebook,
    private readonly source: ImportSource,
    private readonly mapper: ColumnMapper,
    private readonly normalizer: MemberNormalizer,
    private readonly keepBoth: KeepBothPolicy,
    private readonly queue: ImportQueue,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  /**
   * Failures are rethrown so the queue retries; on the last attempt the job is marked failed instead.
   * A message ahead of the cursor is queued again, with a delay, until the batch before it lands.
   */
  async execute(message: ImportQueueMessage, lastAttempt = false): Promise<void> {
    const job = await this.jobs.findById(message.jobId);
    const running = message.phase === 'stage' ? 'staging' : 'committing';
    if (!job || job.status !== running) {
      return;
    }

    const cursor = message.phase === 'stage' ? job.stagedRows : job.committedRows;
    if (message.offset > cursor) {
      const idleFor = this.clock.now().getTime() - new Date(job.updatedAt).getTime();
      if (idleFor < ProcessImportBatch.WAIT_FOR_PROGRESS_MS) {
        await this.queue.send(message, ProcessImportBatch.NEXT_BATCH_DELAY_SECONDS);
      }

      return;
    }

    try {
      if (message.offset < cursor) {
        await this.finishIfDone(job, cursor);
      } else if (message.phase === 'stage') {
        await this.stage(job, message.offset);
      } else {
        await this.commit(job, message.offset);
      }
    } catch (error) {
      if (!lastAttempt) {
        throw error;
      }

      console.error(error);
      await this.jobs.transition(job.id, job.status, {
        status: 'failed',
        error: 'This batch could not be processed. Check the file and import it again.',
        updatedAt: this.clock.now().toISOString(),
      });
    }
  }

  /** Completes a job whose last batch was written but whose final step failed. */
  private async finishIfDone(job: ImportJob, cursor: number): Promise<void> {
    if (cursor < job.totalRows) {
      return;
    }

    if (job.status === 'staging') {
      await this.finishStaging(job);
    } else {
      await this.finishCommit(job, this.clock.now().toISOString());
    }
  }

  /** Checks rows from the file the first time, and re-checks the stored rows after a row is edited. */
  private async stage(job: ImportJob, offset: number): Promise<void> {
    const workspace = await this.workspaces.findById(job.workspaceId);
    if (!workspace || !job.mapping) {
      return;
    }

    const stored = await this.rows.range(job.id, offset, ProcessImportBatch.BATCH_SIZE);
    if (stored.length > 0) {
      await this.recheck(job, offset, stored);

      return;
    }

    const mapping = job.mapping;
    const table = await this.source.read(job);
    const batch = this.batchFrom(table.rows, offset);
    const inputs = batch.map((row) => this.mapper.apply(mapping, row.cells));
    const records = this.normalizer.normalize(workspace.phoneRegion, inputs);
    const classifier = await this.classifier(job, records, offset);

    const staged = batch.map((row, index): StagedRow => {
      const record = records[index];
      if (!record) {
        throw new Error('The domain core returned fewer records than it was given.');
      }

      return {
        position: offset + index,
        rowNumber: row.number,
        cells: row.cells,
        input: inputs[index] ?? {},
        fullName: record.full_name,
        email: record.email,
        phone: record.phone,
        externalRef: record.external_ref,
        attributes: record.attributes,
        ...classifier.classify(record, row.number),
        resolution: null,
        newMemberId: this.ids.next(),
        entryId: this.ids.next(),
      };
    });

    const next = offset + batch.length;
    await this.queueNext(job, 'stage', next);
    if ((await this.rows.stageBatch(job.id, offset, next, staged)) && next >= job.totalRows) {
      await this.finishStaging(job);
    }
  }

  /** Classifies stored rows again in file order, keeping a duplicate's decision while it still points at the same row. */
  private async recheck(job: ImportJob, offset: number, stored: ImportRow[]): Promise<void> {
    const records = stored.map((row) => StoredRecord.from(row));
    const classifier = await this.classifier(job, records, offset);
    const classified = stored.map((row, index) => {
      const classification = classifier.classify(records[index] as MemberRecord, row.rowNumber);
      const sameGroup = classification.status === 'duplicate' && classification.matchRowNumber === row.matchRowNumber;

      return { row, classification, resolution: sameGroup ? row.resolution : null };
    });
    const keptBoth = await this.keepBoth.allowed(
      job.id,
      classified
        .filter((entry) => entry.resolution === 'keep_both')
        .map((entry) => ({ ...entry.row, matchMemberId: entry.classification.matchMemberId })),
    );
    const checks = classified.map(
      ({ row, classification, resolution }): RowCheck => ({
        position: row.position,
        ...classification,
        resolution: resolution === 'keep_both' && !keptBoth.has(row.position) ? null : resolution,
      }),
    );

    const next = offset + stored.length;
    await this.queueNext(job, 'stage', next);
    if ((await this.rows.recheckBatch(job.id, offset, next, checks)) && next >= job.totalRows) {
      await this.finishStaging(job);
    }
  }

  /** Up to BATCH_SIZE rows from `offset`, fewer when their text passes MAX_BATCH_TEXT; always at least one. */
  private batchFrom(rows: TableRow[], offset: number): TableRow[] {
    const batch: TableRow[] = [];
    let text = 0;
    for (const row of rows.slice(offset, offset + ProcessImportBatch.BATCH_SIZE)) {
      text += row.cells.reduce((total, cell) => total + cell.length, 0);
      if (batch.length > 0 && text > ProcessImportBatch.MAX_BATCH_TEXT) {
        break;
      }
      batch.push(row);
    }

    return batch;
  }

  private async classifier(job: ImportJob, records: MemberRecord[], offset: number): Promise<RowClassifier> {
    const keys = RowClassifier.keys(records);
    const [earlier, registry] = await Promise.all([
      this.rows.earliestByKey(job.id, keys, offset),
      this.members.matchesByKey(job.workspaceId, keys),
    ]);

    return new RowClassifier(earlier, registry);
  }

  private async queueNext(job: ImportJob, phase: ImportQueueMessage['phase'], next: number): Promise<void> {
    if (next < job.totalRows) {
      await this.queue.send({ jobId: job.id, phase, offset: next }, ProcessImportBatch.NEXT_BATCH_DELAY_SECONDS);
    }
  }

  private async finishStaging(job: ImportJob): Promise<void> {
    await this.rows.refreshCounts(job.id);
    await this.jobs.transition(job.id, 'staging', { status: 'review', updatedAt: this.clock.now().toISOString() });
  }

  private async commit(job: ImportJob, offset: number): Promise<void> {
    const now = this.clock.now().toISOString();
    if (job.electionId) {
      const election = await this.elections.findById(job.electionId);
      if (!election || !this.rulebook.rules(election.status).voter_list_editable) {
        await this.jobs.transition(job.id, 'committing', {
          status: 'failed',
          error: 'The election’s voter list was locked before the import finished.',
          updatedAt: now,
        });

        return;
      }
    }

    const next = Math.min(offset + ProcessImportBatch.BATCH_SIZE, job.totalRows);
    await this.queueNext(job, 'commit', next);
    if ((await this.rows.commitBatch(job, offset, next, now)) && next >= job.totalRows) {
      await this.finishCommit(job, now);
    }
  }

  private async finishCommit(job: ImportJob, now: string): Promise<void> {
    if (await this.jobs.transition(job.id, 'committing', { status: 'committed', updatedAt: now })) {
      await this.source.discard(job);
      await this.audit.record({
        actorId: job.createdBy,
        workspaceId: job.workspaceId,
        action: 'import.committed',
        targetType: 'import_job',
        targetId: job.id,
        payload: {
          election_id: job.electionId,
          new: job.counts.new,
          updated: job.counts.update,
          duplicates: job.counts.duplicate,
          invalid: job.counts.invalid,
        },
      });
    }
  }
}

/** A stored row as a cleaned record, without the issues the classifier adds. */
const StoredRecord = {
  from(row: ImportRow): MemberRecord {
    const issues = row.issues.filter((issue) => issue.code !== 'ambiguous_match');

    return {
      full_name: row.fullName,
      email: row.email,
      phone: row.phone,
      external_ref: row.externalRef,
      attributes: row.attributes,
      issues,
      valid: !issues.some((issue) => issue.severity === 'error'),
    };
  },
};
