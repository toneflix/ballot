import { env } from 'cloudflare:workers';
import { domainCore } from '@ballot/adapters-cloudflare';
import { describe, expect, it } from 'vitest';
import { signIn } from './helpers';

interface AuditRow {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  payload: string;
  occurred_at: string;
  prev_hash: string;
  hash: string;
}

describe('audit log', () => {
  it('chains every event to the one before it', async () => {
    await signIn('registrar@ochs2010.test');

    const { results } = await env.DB.prepare('SELECT * FROM audit_events ORDER BY seq LIMIT 100').all<AuditRow>();
    expect(results.map((row) => row.action)).toEqual(['auth.link_requested', 'auth.session_started']);

    const core = domainCore();
    let prev = core.auditGenesis();
    for (const row of results) {
      const body = {
        id: row.id,
        actor_id: row.actor_id,
        action: row.action,
        target_type: row.target_type,
        target_id: row.target_id,
        payload: JSON.parse(row.payload),
        occurred_at: row.occurred_at,
      };

      expect(row.prev_hash).toBe(prev);
      expect(row.hash).toBe(core.auditLink(prev, JSON.stringify(body)));
      prev = row.hash;
    }
  });
});
