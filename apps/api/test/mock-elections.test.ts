import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE_ELECTIONS } from '../scripts/sample-data';
import { api, call, signIn } from './helpers';
import { requestCode, verify, withPass } from './voting-fixture';

const WORKSPACE = '/workspaces/ochs2010-alumni';
const OWNER = 'owner@ochs2010.test';

interface Created {
  election: { id: string; status: string; mock: boolean };
  error?: { message: string };
}

const create = (token: string, body: Record<string, unknown> = {}) =>
  call<Created>(`${WORKSPACE}/mock-elections`, token, { method: 'POST', body: { title: 'Mock', voters: 12, ...body } });

const cast = (id: string, token: string, count: number) =>
  call<{ cast: number; remaining: number }>(`/elections/${id}/mock/ballots`, token, {
    method: 'POST',
    body: { count },
  });

describe('mock elections', () => {
  beforeEach(async () => {
    await env.DB.prepare('DELETE FROM sign_in_links').run();
  });

  it('runs from simulated ballots to a signed final count, marked as a mock throughout', async () => {
    const owner = await signIn(OWNER);
    const { status, body } = await create(owner);
    expect(status).toBe(201);
    expect(body.election).toMatchObject({ status: 'open', mock: true });

    const id = body.election.id;
    expect((await cast(id, owner, 5)).body).toEqual({ cast: 5, remaining: 7 });
    expect((await cast(id, owner, 100)).body).toEqual({ cast: 7, remaining: 0 });
    expect((await cast(id, owner, 100)).body).toEqual({ cast: 0, remaining: 0 });

    expect((await call(`/elections/${id}/close`, owner, { method: 'POST' })).status).toBe(200);
    const overview = await call(`/public/elections/${id}/overview`, owner);
    expect(overview.body).toMatchObject({
      ballot_count: 12,
      eligible: 13,
      final_sequence: 1,
      election: { status: 'closed', mock: true },
    });
    expect((await cast(id, owner, 1)).status).toBe(422);
  });

  it('lets a tester vote by hand with a real code', async () => {
    const owner = await signIn(OWNER);
    const { body } = await create(owner, { tester_emails: ['Tester@Example.com', OWNER] });
    const id = body.election.id;

    const { sent, code } = await requestCode(id, 'tester@example.com', 'tester@example.com');
    const { pass } = await verify(sent.challenge_id ?? '', code ?? '');
    const ballot = (await (await api(`/public/elections/${id}/ballot`, withPass(pass ?? ''))).json()) as {
      election: { mock: boolean };
      offices: Array<{ id: string; candidates: Array<{ id: string }> }>;
    };
    expect(ballot.election.mock).toBe(true);

    const choices = ballot.offices.map((office) => ({ office_id: office.id, candidate_id: office.candidates[0]?.id }));
    const voted = await api(
      `/public/elections/${id}/ballots`,
      withPass(pass ?? '', { method: 'POST', body: JSON.stringify({ choices }) }),
    );
    expect(voted.status).toBe(201);
    expect((await call<{ remaining: number }>(`/elections/${id}/mock`, owner)).body.remaining).toBe(12);
  });

  it('keeps mock voters out of the registry and other voter lists', async () => {
    const owner = await signIn(OWNER);
    const before = await call(`${WORKSPACE}/registry-summary`, owner);
    const { body } = await create(owner);

    expect((await call(`${WORKSPACE}/registry-summary`, owner)).body).toEqual(before.body);
    const members = await call<{ items: unknown[] }>(`${WORKSPACE}/members?q=Simulated`, owner);
    expect(members.body.items).toEqual([]);

    const mockMember = await env.DB.prepare('SELECT id FROM members WHERE mock_election_id = ? LIMIT 1')
      .bind(body.election.id)
      .first<{ id: string }>();
    await call(`/elections/${SAMPLE_ELECTIONS.test}/voters`, owner, {
      method: 'POST',
      body: { member_ids: [mockMember?.id] },
    });
    const listed = await env.DB.prepare('SELECT COUNT(*) AS n FROM voter_list_entries WHERE election_id = ?')
      .bind(SAMPLE_ELECTIONS.test)
      .first();
    expect(listed).toEqual({ n: 0 });
  });

  it('copies another ballot and only moves forward through its stages', async () => {
    const owner = await signIn(OWNER);
    const { body } = await create(owner, { stage: 'nomination', copy_from: SAMPLE_ELECTIONS.exco });
    const id = body.election.id;

    const ballot = await call<{ offices: Array<{ title: string; candidates: unknown[] }> }>(
      `/elections/${id}/ballot`,
      owner,
    );
    expect(ballot.body.offices.map((office) => [office.title, office.candidates.length])).toEqual([
      ['President', 3],
      ['Vice President', 2],
      ['General Secretary', 2],
      ['Treasurer', 2],
    ]);

    const source = await call<{ election: object; counts: object }>(`/elections/${SAMPLE_ELECTIONS.exco}`, owner);
    expect(source.body.election).toMatchObject({ status: 'draft', mock: false });
    expect(source.body.counts).toMatchObject({ offices: 4, candidates: 9 });

    const move = (stage: string) => call(`/elections/${id}/mock/stage`, owner, { method: 'POST', body: { stage } });
    expect((await cast(id, owner, 1)).status).toBe(422);
    expect((await move('open')).status).toBe(204);
    expect((await move('accreditation')).status).toBe(422);
    expect((await create(owner, { copy_from: SAMPLE_ELECTIONS.test })).status).toBe(422);
  });

  it('deletes a mock election, and never touches a real one', async () => {
    const owner = await signIn(OWNER);
    const { body } = await create(owner);
    const id = body.election.id;
    await cast(id, owner, 3);

    expect((await call(`/elections/${id}/mock`, owner, { method: 'DELETE' })).status).toBe(204);
    expect((await call(`/elections/${id}`, owner)).status).toBe(404);
    const left = await env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM members WHERE mock_election_id = ?1)
            + (SELECT COUNT(*) FROM role_assignments WHERE scope_id = ?1) AS n`,
    )
      .bind(id)
      .first();
    expect(left).toEqual({ n: 0 });

    const real = `/elections/${SAMPLE_ELECTIONS.exco}/mock`;
    expect((await call(real, owner, { method: 'DELETE' })).status).toBe(422);
    expect((await call(`${real}/stage`, owner, { method: 'POST', body: { stage: 'open' } })).status).toBe(422);
    expect((await call(`/elections/${SAMPLE_ELECTIONS.exco}`, owner)).status).toBe(200);
  });

  it('needs permission to create and run', async () => {
    const umpire = await signIn('umpire1@ochs2010.test');
    expect((await create(umpire)).status).toBe(403);

    const { body } = await create(await signIn(OWNER));
    expect((await cast(body.election.id, umpire, 1)).status).toBe(404);
  });
});
