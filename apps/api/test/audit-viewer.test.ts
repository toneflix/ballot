import { env } from 'cloudflare:workers';
import { D1AuditTrail, SystemClock, UuidV7 } from '@ballot/adapters-cloudflare';
import { describe, expect, it } from 'vitest';
import { SAMPLE_ELECTIONS, SAMPLE_WORKSPACES } from '../scripts/sample-data';
import { api, signIn } from './helpers';

interface AuditPage {
  items: Array<{ seq: number; action: string; actor_name: string | null; target_id: string | null }>;
  next_cursor: string | null;
}

interface ChainCheck {
  checked: number;
  broken_at: number | null;
  next_after: number | null;
}

const trail = () => new D1AuditTrail(env.DB, new UuidV7(), new SystemClock());

async function recordWorkspaceEvents(count: number) {
  for (let index = 0; index < count; index++) {
    await trail().record({
      actorId: null,
      workspaceId: SAMPLE_WORKSPACES.ochs,
      action: 'test.event',
      targetType: 'election',
      targetId: index % 2 === 0 ? SAMPLE_ELECTIONS.exco : SAMPLE_ELECTIONS.test,
      payload: { index },
    });
  }
}

async function walkChain(token: string, limit: number): Promise<ChainCheck[]> {
  const checks: ChainCheck[] = [];
  let after: number | null = 0;

  while (after !== null) {
    const response = await api(`/workspaces/ochs2010-alumni/audit-chain?after=${after}&limit=${limit}`, { token });
    expect(response.status).toBe(200);

    const check = (await response.json()) as ChainCheck;
    checks.push(check);
    after = check.next_after;
  }

  return checks;
}

describe('audit log viewer', () => {
  it("pages a workspace's events newest first and filters by target", async () => {
    const token = await signIn('owner@ochs2010.test');
    await recordWorkspaceEvents(3);

    const first = await api('/workspaces/ochs2010-alumni/audit-events?limit=2', { token });
    expect(first.status).toBe(200);
    const page = (await first.json()) as AuditPage;
    expect(page.items).toHaveLength(2);
    expect(page.items[0]?.seq).toBeGreaterThan(page.items[1]?.seq ?? 0);

    const rest = (await (
      await api(`/workspaces/ochs2010-alumni/audit-events?limit=2&cursor=${page.next_cursor}`, { token })
    ).json()) as AuditPage;
    expect(rest.items).toHaveLength(1);
    expect(rest.next_cursor).toBeNull();

    const filtered = (await (
      await api(`/workspaces/ochs2010-alumni/audit-events?target=${SAMPLE_ELECTIONS.test}`, { token })
    ).json()) as AuditPage;
    expect(filtered.items.map((event) => event.target_id)).toEqual([SAMPLE_ELECTIONS.test]);
  });

  it('keeps the log from roles without workspace audit access', async () => {
    const token = await signIn('registrar@ochs2010.test');

    expect((await api('/workspaces/ochs2010-alumni/audit-events', { token })).status).toBe(403);
  });

  it('walks the whole chain in slices and finds a changed event', async () => {
    const token = await signIn('admin@ochs2010.test');
    await recordWorkspaceEvents(4);

    const intact = await walkChain(token, 2);
    expect(intact.every((check) => check.broken_at === null)).toBe(true);
    expect(intact.reduce((sum, check) => sum + check.checked, 0)).toBeGreaterThanOrEqual(6);

    const target = await env.DB.prepare("SELECT seq FROM audit_events WHERE action = 'test.event' LIMIT 1").first<{
      seq: number;
    }>();
    await env.DB.prepare(`UPDATE audit_events SET payload = '{"index":99}' WHERE seq = ?`).bind(target?.seq).run();

    const tampered = await walkChain(token, 2);
    expect(tampered.at(-1)?.broken_at).toBe(target?.seq);
  });

  it('notices an edited previous hash and treats a cursor past the end as the end', async () => {
    const token = await signIn('admin@ochs2010.test');
    await recordWorkspaceEvents(2);

    const past = (await (
      await api('/workspaces/ochs2010-alumni/audit-chain?after=999999', { token })
    ).json()) as ChainCheck;
    expect(past).toEqual({ checked: 0, broken_at: null, next_after: null });

    const last = await env.DB.prepare('SELECT seq FROM audit_events ORDER BY seq DESC LIMIT 1').first<{
      seq: number;
    }>();
    await env.DB.prepare(`UPDATE audit_events SET prev_hash = '${'0'.repeat(64)}' WHERE seq = ?`)
      .bind(last?.seq)
      .run();

    const after = (last?.seq ?? 1) - 1;
    const check = (await (
      await api(`/workspaces/ochs2010-alumni/audit-chain?after=${after}`, { token })
    ).json()) as ChainCheck;
    expect(check.broken_at).toBe(last?.seq);
  });
});
