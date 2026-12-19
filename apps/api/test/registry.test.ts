import { describe, expect, it } from 'vitest';
import { SAMPLE_ELECTIONS, SAMPLE_MEMBER_COUNT } from '../scripts/sample-data';
import { call, signIn } from './helpers';

describe('member registry and voter list', () => {
  it('summarizes how members can be reached', async () => {
    const token = await signIn('admin@ochs2010.test');
    const summary = await call<Record<string, number>>('/workspaces/ochs2010-alumni/registry-summary', token);

    expect(summary.body).toEqual({ total: SAMPLE_MEMBER_COUNT, reachable_by_email: 20, phone_only: 2, no_contact: 2 });
  });

  it('adds a member by hand with the import checks', async () => {
    const token = await signIn('registrar@ochs2010.test');

    const added = await call<{ member: { phone: string; email: string } }>(
      '/workspaces/ochs2010-alumni/members',
      token,
      {
        method: 'POST',
        body: { full_name: ' New  Member ', email: 'New.Member@Example.com', phone: '0803 111 2222' },
      },
    );
    expect(added.status).toBe(201);
    expect(added.body.member).toMatchObject({ email: 'new.member@example.com', phone: '+2348031112222' });

    const twin = await call<{ error: { details: { member_id: string } } }>(
      '/workspaces/ochs2010-alumni/members',
      token,
      {
        method: 'POST',
        body: { full_name: 'Someone Else', phone: '+234 803 111 2222' },
      },
    );
    expect(twin.status).toBe(409);
    expect(twin.body.error.details.member_id).toBeTruthy();

    const invalid = await call<{ error: { details: { issues: Array<{ code: string }> } } }>(
      '/workspaces/ochs2010-alumni/members',
      token,
      { method: 'POST', body: { full_name: 'Bad Email', email: 'member2@example' } },
    );
    expect(invalid.status).toBe(422);
    expect(invalid.body.error.details.issues.map((issue) => issue.code)).toEqual(['email_invalid']);
  });

  it('keeps contacts away from roles without registry access', async () => {
    const umpire = await signIn('umpire1@ochs2010.test');

    expect((await call('/workspaces/ochs2010-alumni/members', umpire)).status).toBe(403);
    expect((await call(`/elections/${SAMPLE_ELECTIONS.exco}/voters`, umpire)).status).toBe(200);

    const observer = await signIn('observer@ochs2010.test');
    expect((await call(`/elections/${SAMPLE_ELECTIONS.exco}/voters`, observer)).status).toBe(403);
  });

  it('lists the registry on an election in batches and removes voters', async () => {
    const token = await signIn('registrar@ochs2010.test');
    const election = SAMPLE_ELECTIONS.test;
    const { body: registry } = await call<{ total: number }>('/workspaces/ochs2010-alumni/registry-summary', token);

    const batch = await call<{ added: number; next_cursor: string | null }>(
      `/elections/${election}/voters/from-registry`,
      token,
      { method: 'POST', body: {} },
    );
    expect(batch.body).toEqual({ added: registry.total, next_cursor: null });

    const again = await call<{ added: number }>(`/elections/${election}/voters/from-registry`, token, {
      method: 'POST',
      body: {},
    });
    expect(again.body.added).toBe(0);

    const list = await call<{ items: Array<{ id: string }> }>(`/elections/${election}/voters?limit=5`, token);
    expect(list.body.items).toHaveLength(5);
    expect(
      (await call(`/elections/${election}/voters/${list.body.items[0]?.id}`, token, { method: 'DELETE' })).status,
    ).toBe(204);

    const view = await call<{ counts: { voters: number } }>(`/elections/${election}`, token);
    expect(view.body.counts.voters).toBe(registry.total - 1);
  });

  it('locks the voter list once accreditation opens', async () => {
    const { env } = await import('cloudflare:workers');
    await env.DB.prepare("UPDATE elections SET status = 'accreditation' WHERE id = ?")
      .bind(SAMPLE_ELECTIONS.test)
      .run();
    const token = await signIn('registrar@ochs2010.test');

    const response = await call(`/elections/${SAMPLE_ELECTIONS.test}/voters/from-registry`, token, {
      method: 'POST',
      body: {},
    });
    expect(response.status).toBe(422);
  });
});
