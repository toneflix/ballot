import type { AccessControl } from '../access/access-control';
import { Scopes } from '../access/rbac';
import type { User } from '../shared/entities';
import type { GetWorkspace } from '../workspaces/get-workspace';
import type { AuditChainChecker, AuditLog } from './audit-event';

export interface ChainCheck {
  checked: number;
  /** The first event whose hash or position does not follow, or null when the slice is intact. */
  brokenAtSeq: number | null;
  /** Pass back as `afterSeq` to check the next slice; null once the head of the log is reached. */
  nextAfterSeq: number | null;
}

/**
 * Checks one slice of the system-wide audit chain. The chain spans every workspace, so callers walk it
 * slice by slice and only learn sequence numbers and the outcome, never other workspaces' events.
 */
export class VerifyAuditChain {
  static readonly MAX_SLICE = 500;

  constructor(
    private readonly getWorkspace: GetWorkspace,
    private readonly log: AuditLog,
    private readonly checker: AuditChainChecker,
    private readonly access: AccessControl,
  ) {}

  async execute(user: User, workspaceIdOrSlug: string, afterSeq: number, limit: number): Promise<ChainCheck> {
    const { workspace } = await this.getWorkspace.execute(user, workspaceIdOrSlug);
    await this.access.ensure(user, 'view_workspace_audit', Scopes.workspace(workspace.id));

    const size = Math.min(Math.max(Math.trunc(limit), 1), VerifyAuditChain.MAX_SLICE);
    const { previous, events } = await this.log.chainSlice(afterSeq, size);
    if (afterSeq > 0 && !previous) {
      return { checked: 0, brokenAtSeq: events.length > 0 ? afterSeq : null, nextAfterSeq: null };
    }

    const gap = events.findIndex((event, index) => event.seq !== afterSeq + index + 1);
    const prevHash = previous?.hash ?? this.checker.genesis();
    const broken = this.checker.firstBreak(prevHash, gap === -1 ? events : events.slice(0, gap));
    const firstBad = broken ?? (gap === -1 ? null : gap);

    if (firstBad !== null) {
      return { checked: firstBad, brokenAtSeq: afterSeq + firstBad + 1, nextAfterSeq: null };
    }

    const last = events.at(-1);

    return {
      checked: events.length,
      brokenAtSeq: null,
      nextAfterSeq: events.length === size && last ? last.seq : null,
    };
  }
}
