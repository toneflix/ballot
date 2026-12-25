import { env } from 'cloudflare:workers';
import { ResetSql } from '@ballot/adapters-cloudflare/reset-sql';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE_ELECTIONS, SAMPLE_WORKSPACES, sampleDataSql } from '../scripts/sample-data';
import { api, call, signIn } from './helpers';
import { accredit, createVotingElection, setElectionStatus, type VotingFixture, withPass } from './voting-fixture';

const ADMIN = 'admin@ballot.test';

const count = async (table: string, where = '1 = 1', ...binds: string[]) =>
  (
    await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`)
      .bind(...binds)
      .first<{ n: number }>()
  )?.n;

const box = (electionId: string) => env.BALLOT_BOX.get(env.BALLOT_BOX.idFromName(electionId));

async function vote(fixture: VotingFixture, index: number): Promise<number> {
  const pass = await accredit(fixture.electionId, fixture.members[index] ?? (undefined as never));
  const choices = fixture.offices.map((office) => ({ office_id: office.id, candidate_id: office.candidates[0] }));
  const response = await api(
    `/public/elections/${fixture.electionId}/ballots`,
    withPass(pass, { method: 'POST', body: JSON.stringify({ choices }) }),
  );

  return response.status;
}

const titleOf = async (electionId: string) =>
  (await env.DB.prepare('SELECT title FROM elections WHERE id = ?').bind(electionId).first<{ title: string }>())
    ?.title ?? '';

const reset = (path: string, token: string, confirmation: string) =>
  call<{ error?: { message: string } }>(`${path}/reset`, token, { method: 'POST', body: { confirmation } });

describe('resets', () => {
  beforeEach(async () => {
    env.RESETS_ENABLED = '1';
    await env.DB.prepare('DELETE FROM sign_in_links').run();
  });

  afterEach(() => {
    env.RESETS_ENABLED = undefined;
  });

  it('refuses everything while the flag is off', async () => {
    env.RESETS_ENABLED = undefined;
    const token = await signIn(ADMIN);

    expect((await call('/system/resets', token)).body).toEqual({ enabled: false, allowed: true });
    for (const [path, confirmation] of [
      ['/system', 'reset everything'],
      ['/workspaces/ochs2010-alumni', 'OCHS2010 Alumni'],
      [`/elections/${SAMPLE_ELECTIONS.exco}`, '2026 exco election'],
    ] as const) {
      const refused = await reset(path, token, confirmation);
      expect(refused.status).toBe(403);
      expect(refused.body.error?.message).toContain('turned off');
    }
    expect(await count('elections', 'id = ?', SAMPLE_ELECTIONS.exco)).toBe(1);
  });

  it('refuses anyone without the reset permission, and a wrong confirmation', async () => {
    const owner = await signIn('owner@ochs2010.test');
    expect((await call('/system/resets', owner)).body).toEqual({ enabled: true, allowed: false });
    expect((await reset('/system', owner, 'reset everything')).status).toBe(403);
    expect((await reset('/workspaces/ochs2010-alumni', owner, 'OCHS2010 Alumni')).status).toBe(403);

    const admin = await signIn(ADMIN);
    expect((await reset('/system', admin, 'yes')).status).toBe(422);
    expect((await reset('/workspaces/ochs2010-alumni', admin, 'Demo Workspace')).status).toBe(422);
    expect(await count('workspaces')).toBe(2);
  });

  it('returns a finished election to draft with an empty box that takes new votes', async () => {
    const fixture = await createVotingElection('open');
    expect(await vote(fixture, 0)).toBe(201);
    expect(await vote(fixture, 2)).toBe(201);

    const owner = await signIn('owner@ochs2010.test');
    expect((await api(`/elections/${fixture.electionId}/close`, { method: 'POST', token: owner })).status).toBe(200);
    expect((await env.FILES.list({ prefix: `elections/${fixture.electionId}/` })).objects).not.toHaveLength(0);

    const admin = await signIn(ADMIN);
    const done = await reset(`/elections/${fixture.electionId}`, admin, await titleOf(fixture.electionId));
    expect(done.status).toBe(204);

    const row = await env.DB.prepare('SELECT status, closed_at, final_sequence FROM elections WHERE id = ?')
      .bind(fixture.electionId)
      .first();
    expect(row).toEqual({ status: 'draft', closed_at: null, final_sequence: null });
    expect(await count('accreditations', 'election_id = ?', fixture.electionId)).toBe(0);
    expect(await count('voter_list_entries', 'election_id = ?', fixture.electionId)).toBe(5);
    expect(await count('candidates', 'election_id = ?', fixture.electionId)).toBe(3);
    expect(await box(fixture.electionId).turnout()).toBe(0);
    expect((await env.FILES.list({ prefix: `elections/${fixture.electionId}/` })).objects).toHaveLength(0);

    await setElectionStatus(fixture.electionId, 'open');
    expect(await vote(fixture, 0)).toBe(201);
    expect(await box(fixture.electionId).turnout()).toBe(1);
  });

  it('empties a workspace but keeps it and its people, and leaves the audit chain intact', async () => {
    const fixture = await createVotingElection('open');
    expect(await vote(fixture, 0)).toBe(201);

    const admin = await signIn(ADMIN);
    expect((await reset('/workspaces/ochs2010-alumni', admin, 'OCHS2010 Alumni')).status).toBe(204);

    expect(await count('elections', 'workspace_id = ?', SAMPLE_WORKSPACES.ochs)).toBe(0);
    expect(await count('members', 'workspace_id = ?', SAMPLE_WORKSPACES.ochs)).toBe(0);
    expect(await count('role_assignments', "scope_type = 'election'")).toBe(0);
    expect(await count('role_assignments', 'scope_id = ?', SAMPLE_WORKSPACES.ochs)).toBe(3);
    expect(await count('storage_cleanups')).toBe(0);
    expect(await box(fixture.electionId).turnout()).toBe(0);

    const owner = await signIn('owner@ochs2010.test');
    const chain = await call<{ checked: number; broken_at: number | null }>(
      '/workspaces/ochs2010-alumni/audit-chain',
      owner,
    );
    expect(chain.body.checked).toBeGreaterThan(0);
    expect(chain.body.broken_at).toBeNull();

    await env.DB.batch(sampleDataSql().map((sql) => env.DB.prepare(sql)));
  });

  it('clears the whole system but keeps the super admin signed in', async () => {
    const admin = await signIn(ADMIN);
    expect((await reset('/system', admin, 'reset everything')).status).toBe(204);

    expect((await call('/me', admin)).status).toBe(200);
    expect(await count('workspaces')).toBe(0);
    expect(await count('members')).toBe(0);
    expect(await count('users')).toBe(2);
    const { results } = await env.DB.prepare('SELECT seq, action FROM audit_events').all();
    expect(results).toEqual([{ seq: 1, action: 'system.reset' }]);

    await env.DB.batch(sampleDataSql().map((sql) => env.DB.prepare(sql)));
  });

  it('lets a system role with the reset permission clear everything and keep its access', async () => {
    const admin = await signIn(ADMIN);
    const create = (path: string, body: object) => call<{ id: string }>(path, admin, { method: 'POST', body });
    const resetter = await create('/system/custom-roles', {
      name: 'Test runner',
      scope_type: 'system',
      permissions: ['reset_data'],
    });
    const helper = await create('/workspaces/ochs2010-alumni/custom-roles', {
      name: 'Helper',
      scope_type: 'workspace',
      permissions: ['manage_registry'],
    });
    expect([resetter.status, helper.status]).toEqual([201, 201]);

    const person = { email: 'runner@ballot.test', name: 'Runner', custom_role_id: resetter.body.id };
    expect((await create('/system/roles', person)).status).toBe(201);

    const runner = await signIn(person.email);
    expect((await reset('/system', runner, 'reset everything')).status).toBe(204);
    expect((await call('/system/resets', runner)).body).toEqual({ enabled: true, allowed: true });
    expect(await count('custom_roles')).toBe(1);

    await env.DB.prepare('DELETE FROM custom_roles').run();
    await env.DB.prepare('DELETE FROM users WHERE email = ?').bind(person.email).run();
    await env.DB.batch(sampleDataSql().map((sql) => env.DB.prepare(sql)));
  });

  it('covers every table a system reset should empty', async () => {
    const kept = new Set(['users', 'sessions', 'sign_in_links', 'role_assignments', 'storage_cleanups']);
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations'",
    ).all<{ name: string }>();

    await env.DB.batch(ResetSql.system().map((sql) => env.DB.prepare(sql)));
    for (const { name } of results.filter((table) => !kept.has(table.name))) {
      expect(await count(name), name).toBe(0);
    }

    await env.DB.batch(sampleDataSql().map((sql) => env.DB.prepare(sql)));
  });
});
