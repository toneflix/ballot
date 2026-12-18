import type { AuditChainChecker, AuditEvent } from '@ballot/app';
import { AuditBody } from '../d1/audit-body';
import { domainCore } from './domain-core';

export class WasmAuditChainChecker implements AuditChainChecker {
  genesis(): string {
    return domainCore().auditGenesis();
  }

  firstBreak(prevHash: string, events: AuditEvent[]): number | null {
    const misplaced = events.findIndex((event, index) => event.prevHash !== (events[index - 1]?.hash ?? prevHash));
    const links = events.map((event) => [
      new AuditBody({
        id: event.id,
        actor_id: event.actorId,
        workspace_id: event.workspaceId,
        action: event.action,
        target_type: event.targetType,
        target_id: event.targetId,
        payload: event.payload,
        occurred_at: event.occurredAt,
      }).toJSON(),
      event.hash,
    ]);
    const broken = domainCore().auditFirstBreak(prevHash, JSON.stringify(links));
    const candidates = [misplaced, broken].filter((index) => index !== -1);

    return candidates.length > 0 ? Math.min(...candidates) : null;
  }
}
