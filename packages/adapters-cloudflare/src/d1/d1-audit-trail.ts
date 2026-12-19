import type { AuditEventInput, AuditTrail, Clock, IdGenerator } from '@ballot/app';
import { domainCore } from '../domain/domain-core';
import { AuditBody } from './audit-body';

const MAX_APPEND_ATTEMPTS = 5;

/** Appends hash-chained audit events. `seq` is the primary key, so two writers racing for the same slot cannot both win. */
export class D1AuditTrail implements AuditTrail {
  constructor(
    private readonly db: D1Database,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async record(event: AuditEventInput): Promise<void> {
    const id = this.ids.next();
    const occurredAt = this.clock.now().toISOString();
    const workspaceId = event.workspaceId ?? null;
    const body = new AuditBody({
      id,
      actor_id: event.actorId,
      workspace_id: workspaceId,
      action: event.action,
      target_type: event.targetType,
      target_id: event.targetId,
      payload: event.payload,
      occurred_at: occurredAt,
    }).toJSON();

    for (let attempt = 1; attempt <= MAX_APPEND_ATTEMPTS; attempt++) {
      const last = await this.db
        .prepare('SELECT seq, hash FROM audit_events ORDER BY seq DESC LIMIT 1')
        .first<{ seq: number; hash: string }>();
      const core = domainCore();
      const prevHash = last?.hash ?? core.auditGenesis();
      const hash = core.auditLink(prevHash, JSON.stringify(body));

      const result = await this.db
        .prepare(
          `INSERT INTO audit_events
             (seq, id, actor_id, workspace_id, action, target_type, target_id, payload, occurred_at, prev_hash, hash)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (seq) DO NOTHING`,
        )
        .bind(
          (last?.seq ?? 0) + 1,
          id,
          event.actorId,
          workspaceId,
          event.action,
          event.targetType,
          event.targetId,
          JSON.stringify(event.payload),
          occurredAt,
          prevHash,
          hash,
        )
        .run();

      if (result.meta.changes === 1) {
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, Math.random() * 20 * attempt));
    }

    throw new Error('Could not append to the audit log.');
  }
}
