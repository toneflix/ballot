import type { Page, PageRequest } from '../shared/pagination';

/** One stored audit event, as the log viewer and the chain check read it. */
export interface AuditEvent {
  seq: number;
  id: string;
  actorId: string | null;
  actorName: string | null;
  workspaceId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  payload: Record<string, unknown>;
  occurredAt: string;
  prevHash: string;
  hash: string;
}

export interface AuditLog {
  /** Newest first; the cursor is the lowest `seq` already shown. */
  listForWorkspace(workspaceId: string, page: PageRequest, targetId?: string): Promise<Page<AuditEvent>>;
  /** Up to `limit` events in chain order starting after `afterSeq`, plus the event at `afterSeq` itself. */
  chainSlice(afterSeq: number, limit: number): Promise<{ previous: AuditEvent | null; events: AuditEvent[] }>;
}

/** Recomputes audit hashes with the domain core. */
export interface AuditChainChecker {
  genesis(): string;
  /** Index of the first event whose stored or recomputed hash does not follow from `prevHash`, or null. */
  firstBreak(prevHash: string, events: AuditEvent[]): number | null;
}
