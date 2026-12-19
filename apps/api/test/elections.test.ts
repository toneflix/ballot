import { describe, expect, it } from 'vitest';
import { SAMPLE_ELECTIONS } from '../scripts/sample-data';
import { call, signIn } from './helpers';

interface Ballot {
  offices: Array<{ id: string; title: string; candidates: Array<{ id: string; name: string }> }>;
}

describe('elections and ballots', () => {
  it('lets a workspace admin create an election and build its ballot', async () => {
    const token = await signIn('admin@ochs2010.test');

    const created = await call<{ election: { id: string; status: string } }>(
      '/workspaces/ochs2010-alumni/elections',
      token,
      { method: 'POST', body: { title: '  2027 by-election ', opens_at: '2027-01-10T08:00:00Z', closes_at: null } },
    );
    expect(created.status).toBe(201);
    expect(created.body.election.status).toBe('draft');
    const id = created.body.election.id;

    const office = await call<{ office: { id: string } }>(`/elections/${id}/offices`, token, {
      method: 'POST',
      body: { title: 'Welfare Officer', seats: 1, allow_abstain: true },
    });
    expect(office.status).toBe(201);

    const candidate = await call(`/elections/${id}/candidates`, token, {
      method: 'POST',
      body: { office_id: office.body.office.id, name: 'Sample Candidate' },
    });
    expect(candidate.status).toBe(201);

    const ballot = await call<Ballot>(`/elections/${id}/ballot`, token);
    expect(ballot.body.offices).toEqual([
      expect.objectContaining({
        title: 'Welfare Officer',
        candidates: [expect.objectContaining({ name: 'Sample Candidate' })],
      }),
    ]);

    const view = await call<{ counts: Record<string, number>; rules: Record<string, boolean> }>(
      `/elections/${id}`,
      token,
    );
    expect(view.body.counts).toEqual({ offices: 1, candidates: 1, voters: 0, umpires: 0 });
    expect(view.body.rules).toEqual({ ballot_editable: true, voter_list_editable: true });
  });

  it('rejects a closing time before the opening time', async () => {
    const token = await signIn('admin@ochs2010.test');
    const response = await call(`/elections/${SAMPLE_ELECTIONS.test}`, token, {
      method: 'PATCH',
      body: { title: 'Test election', opens_at: '2027-01-10T08:00:00Z', closes_at: '2027-01-09T08:00:00Z' },
    });

    expect(response.status).toBe(422);
  });

  it('freezes the ballot once voting opens', async () => {
    const { env } = await import('cloudflare:workers');
    const token = await signIn('owner@ochs2010.test');
    const ballot = await call<Ballot>(`/elections/${SAMPLE_ELECTIONS.exco}/ballot`, token);
    const officeId = ballot.body.offices[0]?.id;

    await env.DB.prepare("UPDATE elections SET status = 'open' WHERE id = ?").bind(SAMPLE_ELECTIONS.exco).run();
    const response = await call(`/offices/${officeId}`, token, { method: 'DELETE' });
    await env.DB.prepare("UPDATE elections SET status = 'draft' WHERE id = ?").bind(SAMPLE_ELECTIONS.exco).run();

    expect(response.status).toBe(422);
  });

  it('keeps candidates out of election roles and roles out of candidacy', async () => {
    const owner = await signIn('owner@ochs2010.test');
    const ballot = await call<Ballot>(`/elections/${SAMPLE_ELECTIONS.exco}/ballot`, owner);
    const office = ballot.body.offices[0];

    const asUmpire = await call('/workspaces/ochs2010-alumni/roles', owner, {
      method: 'POST',
      body: {
        email: 'member1@example.com',
        name: 'Sample Member 1',
        role: 'umpire',
        election_id: SAMPLE_ELECTIONS.exco,
      },
    });
    expect(asUmpire.status).toBe(422);

    const members = await call<{ items: Array<{ id: string; email: string | null }> }>(
      '/workspaces/ochs2010-alumni/members?q=member20@',
      owner,
    );
    const member = members.body.items[0];
    expect(member).toBeDefined();

    const granted = await call('/workspaces/ochs2010-alumni/roles', owner, {
      method: 'POST',
      body: { email: member?.email, name: 'Sample Member 20', role: 'observer', election_id: SAMPLE_ELECTIONS.exco },
    });
    expect(granted.status).toBe(201);

    const standing = await call(`/elections/${SAMPLE_ELECTIONS.exco}/candidates`, owner, {
      method: 'POST',
      body: { office_id: office?.id, member_id: member?.id },
    });
    expect(standing.status).toBe(422);
  });

  it('hides elections from people without a role on them and forbids viewers from editing', async () => {
    const observer = await signIn('observer@ochs2010.test');

    expect((await call(`/elections/${SAMPLE_ELECTIONS.test}`, observer)).status).toBe(404);
    expect(
      (await call(`/elections/${SAMPLE_ELECTIONS.exco}/offices`, observer, { method: 'POST', body: { title: 'X' } }))
        .status,
    ).toBe(403);
  });
});
