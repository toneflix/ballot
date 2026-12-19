import type { MemberInput, MemberIssue } from '../entities';
import type { ImportFormat } from '../parsers/import-file';

export const IMPORT_STATUSES = [
  'mapping',
  'staging',
  'review',
  'committing',
  'committed',
  'failed',
  'cancelled',
] as const;

export type ImportStatus = (typeof IMPORT_STATUSES)[number];

export const IMPORT_TARGETS = ['full_name', 'email', 'phone', 'external_ref', 'attribute', 'ignore'] as const;

export type ImportTarget = (typeof IMPORT_TARGETS)[number];

/** Where one column of the file goes. Several columns may feed the name, such as first and last name. */
export interface ColumnMapping {
  index: number;
  target: ImportTarget;
  attribute?: string | undefined;
}

export interface ImportMapping {
  columns: ColumnMapping[];
}

export interface ImportCounts {
  new: number;
  update: number;
  duplicate: number;
  invalid: number;
  flagged: number;
}

/** A staged import of a member list: uploaded, mapped, checked, then committed in batches. */
export interface ImportJob {
  id: string;
  workspaceId: string;
  /** When set, committed members are also added to this election's voter list. */
  electionId: string | null;
  fileKey: string;
  fileName: string;
  format: ImportFormat;
  sheet: string | null;
  mapping: ImportMapping | null;
  status: ImportStatus;
  totalRows: number;
  stagedRows: number;
  committedRows: number;
  counts: ImportCounts;
  error: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export const IMPORT_ROW_STATUSES = ['new', 'update', 'duplicate', 'invalid'] as const;

export type ImportRowStatus = (typeof IMPORT_ROW_STATUSES)[number];

export const IMPORT_RESOLUTIONS = ['merge', 'keep_both', 'skip'] as const;

export type ImportResolution = (typeof IMPORT_RESOLUTIONS)[number];

/** Rows to list: those that need a look (duplicates, invalid rows, or any issue), or one status. */
export type ImportRowFilter = 'needs_review' | 'all' | ImportRowStatus;

export interface ImportRow {
  jobId: string;
  /** Zero-based order in the file; batches are ranges of positions. */
  position: number;
  /** The row number the admin sees in their file. */
  rowNumber: number;
  cells: string[];
  /** The values as mapped from the file, before cleaning, so the report can show what was wrong. */
  input: MemberInput;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  externalRef: string | null;
  attributes: Record<string, string>;
  issues: MemberIssue[];
  status: ImportRowStatus;
  /** The registry member this row matches. */
  matchMemberId: string | null;
  /** The earlier row of the same file this row duplicates. */
  matchRowNumber: number | null;
  /** What to do with a duplicate; merge when not chosen. */
  resolution: ImportResolution | null;
  /** Ids reserved at staging so commits can run as set-based statements. */
  newMemberId: string;
  entryId: string;
  committedMemberId: string | null;
}

export type StagedRow = Omit<ImportRow, 'jobId' | 'committedMemberId'>;

/** A stored row's fresh classification from a re-check. */
export type RowCheck = Pick<
  ImportRow,
  'position' | 'status' | 'issues' | 'matchMemberId' | 'matchRowNumber' | 'resolution'
>;
