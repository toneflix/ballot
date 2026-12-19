import type { Page, PageRequest } from '../shared/pagination';
import type {
  KeyMatch,
  MatchKeys,
  Member,
  MemberInput,
  MemberRecord,
  RegistrySummary,
  VoterListEntry,
  VoterListMember,
} from './entities';
import type { ImportJob, ImportRow, ImportRowFilter, RowCheck, StagedRow } from './import/entities';
import type { EarlierRow } from './import/row-classifier';

/** The domain core's member cleaning rules. */
export interface MemberNormalizer {
  normalize(region: string, members: MemberInput[]): MemberRecord[];
  /** Regions whose national phone numbers can be read. */
  phoneRegions(): string[];
}

export interface MemberRepository {
  findById(id: string): Promise<Member | null>;
  list(workspaceId: string, page: PageRequest, search?: string): Promise<Page<Member>>;
  /** For each key, up to two members holding it: enough to tell a single match from an ambiguous one. */
  matchesByKey(workspaceId: string, keys: MatchKeys): Promise<KeyMatch[]>;
  create(member: Member): Promise<void>;
  update(member: Member): Promise<void>;
  summary(workspaceId: string): Promise<RegistrySummary>;
}

export interface VoterListRepository {
  findById(id: string): Promise<VoterListEntry | null>;
  list(electionId: string, page: PageRequest, search?: string): Promise<Page<VoterListMember>>;
  countListed(electionId: string): Promise<number>;
  /** Lists the given members of the workspace, relisting removed ones. Returns how many were listed. */
  addMembers(
    electionId: string,
    workspaceId: string,
    entries: Array<{ id: string; memberId: string }>,
    now: string,
  ): Promise<number>;
  remove(id: string): Promise<void>;
}

export interface ImportJobRepository {
  findById(id: string): Promise<ImportJob | null>;
  list(workspaceId: string, page: PageRequest): Promise<Page<ImportJob>>;
  create(job: ImportJob): Promise<void>;
  update(job: ImportJob): Promise<void>;
  /** Moves the job between statuses only if it is still in `from`. Returns false when another request moved it first. */
  transition(id: string, from: ImportJob['status'], changes: Partial<ImportJob>): Promise<boolean>;
}

export interface ImportRowRepository {
  /**
   * For each key, the first row of the earliest group holding it among valid rows before `beforePosition`.
   * A duplicate counts as the row it duplicates.
   */
  earliestByKey(jobId: string, keys: MatchKeys, beforePosition: number): Promise<EarlierRow[]>;
  /**
   * Writes one batch of staged rows and advances the job's staging cursor from `offset` to `next`.
   * Does nothing and returns false when the cursor has already moved, so redelivered batches are harmless.
   */
  stageBatch(jobId: string, offset: number, next: number, rows: StagedRow[]): Promise<boolean>;
  /** Stored rows from `offset` in file order, up to `limit`. */
  range(jobId: string, offset: number, limit: number): Promise<ImportRow[]>;
  /** Saves re-checked classifications for [offset, next) and advances the staging cursor, like `stageBatch`. */
  recheckBatch(jobId: string, offset: number, next: number, checks: RowCheck[]): Promise<boolean>;
  /** How many valid rows of the job carry each of these member numbers. */
  externalRefCounts(jobId: string, externalRefs: string[]): Promise<Map<string, number>>;
  /**
   * Commits rows at positions [offset, next) to the registry, and to the voter list when the job has an
   * election, then advances the commit cursor. Returns false when the cursor has already moved.
   */
  commitBatch(job: ImportJob, offset: number, next: number, now: string): Promise<boolean>;
  /** Recounts the job's rows by status and saves the counts on the job. */
  refreshCounts(jobId: string): Promise<void>;
  find(jobId: string, rowNumber: number): Promise<ImportRow | null>;
  list(jobId: string, filter: ImportRowFilter, page: PageRequest): Promise<Page<ImportRow>>;
  update(row: ImportRow): Promise<void>;
}

export interface ImportQueueMessage {
  jobId: string;
  phase: 'stage' | 'commit';
  offset: number;
}

export interface ImportQueue {
  /** Queues a batch; `delaySeconds` holds it back so the batch before it can finish writing. */
  send(message: ImportQueueMessage, delaySeconds?: number): Promise<void>;
}
