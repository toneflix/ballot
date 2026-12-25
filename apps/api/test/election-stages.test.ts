import { createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../src/index';
import { call, signIn } from './helpers';
import { createVotingElection } from './voting-fixture';

interface Stages {
  stages: Array<{ stage: string; blockers: Array<{ code: string; message: string }> }>;
}

const HOUR = 60 * 60 * 1000;
const fromNow = (ms: number) => new Date(Date.now() + ms).toISOString();

const run = (sql: string, ...binds: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...binds)
    .run();

const setTimes = (id: string, opensAt: string | null, closesAt: string | null) =>
  run('UPDATE elections SET opens_at = ?, closes_at = ? WHERE id = ?', opensAt, closesAt, id);

const election = (id: string) =>
  env.DB.prepare('SELECT status, opens_at FROM elections WHERE id = ?')
    .bind(id)
    .first<{ status: string; opens_at: string | null }>();

async function auditOf(id: string) {
  const { results } = await env.DB.prepare(
    "SELECT action, actor_id, payload FROM audit_events WHERE target_id = ? AND action LIKE 'election.%' ORDER BY id",
  )
    .bind(id)
    .all<{ action: string; actor_id: string | null; payload: string }>();

  return results.map((row) => ({ ...row, payload: JSON.parse(row.payload) }));
}

async function blockersOf(id: string, token: string) {
  const { body } = await call<Stages>(`/elections/${id}/stages`, token);

  return Object.fromEntries(body.stages.map(({ stage, blockers }) => [stage, blockers.map(({ code }) => code)]));
}

const open = (id: string, stage: string, token: string) =>
  call<{ election: { status: string }; error: { message: string } }>(`/elections/${id}/stages`, token, {
    method: 'POST',
    body: { stage },
  });

const saveNominations = (id: string, token: string) =>
  call(`/elections/${id}/nomination-settings`, token, {
    method: 'PUT',
    body: {
      who: 'listed_voters',
      seconders_required: 0,
      per_person_per_office: 1,
      allow_self: false,
      show_public: false,
      opens_at: null,
      closes_at: null,
    },
  });

const runCron = () => worker.scheduled(createScheduledController({ cron: '*/5 * * * *' }), env);

beforeEach(() => run('DELETE FROM sign_in_links'));

describe('opening stages by hand', () => {
  it('moves a ready election from draft to voting and records each move', async () => {
    const { electionId } = await createVotingElection('draft');
    const token = await signIn('manager@ochs2010.test');

    expect((await saveNominations(electionId, token)).status).toBe(200);
    expect((await open(electionId, 'nomination', token)).body.election.status).toBe('nomination');
    expect((await call(`/elections/${electionId}/nominations/close`, token, { method: 'POST' })).status).toBe(200);
    expect((await open(electionId, 'accreditation', token)).body.election.status).toBe('accreditation');
    expect((await open(electionId, 'open', token)).body.election.status).toBe('open');
    expect(await blockersOf(electionId, token)).toEqual({});

    const moves = await auditOf(electionId);
    expect(moves.map(({ action, payload }) => [action, payload.from, payload.by])).toEqual([
      ['election.nominations_opened', 'draft', 'manager'],
      ['election.accreditation_opened', 'nomination', 'manager'],
      ['election.voting_opened', 'accreditation', 'manager'],
    ]);
    expect(moves.every((move) => move.actor_id)).toBe(true);
  });

  it('names everything an empty election is missing and refuses to open it', async () => {
    const token = await signIn('admin@ochs2010.test');
    const created = await call<{ election: { id: string } }>('/workspaces/ochs2010-alumni/elections', token, {
      method: 'POST',
      body: { title: 'Empty election' },
    });
    const { id } = created.body.election;

    expect(await blockersOf(id, token)).toEqual({
      nomination: ['nominations_not_set_up'],
      accreditation: ['no_voters'],
      open: ['no_voters', 'no_offices', 'too_few_umpires'],
    });
    expect((await open(id, 'open', token)).status).toBe(422);
    expect((await election(id))?.status).toBe('draft');
  });

  it('needs a candidate for every office, two umpires and a closing time still ahead', async () => {
    const { electionId, offices } = await createVotingElection('accreditation');
    const token = await signIn('manager@ochs2010.test');
    await run('DELETE FROM candidates WHERE office_id = ?', offices[1]?.id);
    await run(
      "DELETE FROM role_assignments WHERE id = (SELECT id FROM role_assignments WHERE scope_id = ? AND role = 'umpire' LIMIT 1)",
      electionId,
    );
    await setTimes(electionId, fromNow(-2 * HOUR), fromNow(-HOUR));

    const refused = await open(electionId, 'open', token);

    expect(refused.status).toBe(422);
    expect(refused.body.error.message).toContain('Add a candidate for Treasurer.');
    expect(await blockersOf(electionId, token)).toEqual({
      open: ['offices_without_candidates', 'too_few_umpires', 'closing_time_passed'],
    });
  });

  it('counts anyone allowed to sign the result as an umpire', async () => {
    const { electionId } = await createVotingElection('accreditation');
    const token = await signIn('manager@ochs2010.test');

    await run(
      "UPDATE role_assignments SET role = NULL, permission = 'sign_result' WHERE scope_id = ? AND role = 'umpire'",
      electionId,
    );

    expect(await blockersOf(electionId, token)).toEqual({ open: [] });
  });

  it('waits for nominations to be closed', async () => {
    const { electionId } = await createVotingElection('draft');
    const token = await signIn('manager@ochs2010.test');
    await saveNominations(electionId, token);

    expect(await blockersOf(electionId, token)).toEqual({
      nomination: [],
      accreditation: ['nominations_not_closed'],
      open: ['nominations_not_closed'],
    });
  });

  it('never moves back', async () => {
    const { electionId } = await createVotingElection('open');
    const token = await signIn('manager@ochs2010.test');

    expect((await open(electionId, 'accreditation', token)).status).toBe(422);
    expect((await election(electionId))?.status).toBe('open');
  });

  it('brings the opening time forward when voting opens early', async () => {
    const { electionId } = await createVotingElection('accreditation');
    const token = await signIn('manager@ochs2010.test');
    const planned = fromNow(HOUR);
    await setTimes(electionId, planned, fromNow(2 * HOUR));

    expect((await open(electionId, 'open', token)).status).toBe(200);

    expect(Date.parse((await election(electionId))?.opens_at ?? '')).toBeLessThanOrEqual(Date.now());
    expect((await auditOf(electionId))[0]?.payload.planned_for).toBe(planned);
  });

  it('is only for people who can open and close the election', async () => {
    const { electionId } = await createVotingElection('accreditation');
    const token = await signIn('umpire1@ochs2010.test');

    expect((await call(`/elections/${electionId}/stages`, token)).status).toBe(403);
    expect((await open(electionId, 'open', token)).status).toBe(403);
  });
});

describe('opening voting on schedule', () => {
  it('opens a ready election at its time and records the schedule as the mover', async () => {
    const { electionId } = await createVotingElection('accreditation');
    const planned = fromNow(-1000);
    await setTimes(electionId, planned, fromNow(HOUR));

    await runCron();

    expect(await election(electionId)).toEqual({ status: 'open', opens_at: planned });
    expect(await auditOf(electionId)).toEqual([
      expect.objectContaining({
        action: 'election.voting_opened',
        actor_id: null,
        payload: expect.objectContaining({ by: 'schedule', from: 'accreditation' }),
      }),
    ]);
  });

  it('leaves drafts, early elections and elections with something missing alone', async () => {
    const [draft, early, missing] = await Promise.all([
      createVotingElection('draft'),
      createVotingElection('accreditation'),
      createVotingElection('accreditation'),
    ]);
    await setTimes(draft.electionId, fromNow(-1000), null);
    await setTimes(early.electionId, fromNow(HOUR), null);
    await setTimes(missing.electionId, fromNow(-1000), null);
    await run("DELETE FROM role_assignments WHERE scope_id = ? AND role = 'umpire'", missing.electionId);

    await runCron();

    expect((await election(draft.electionId))?.status).toBe('draft');
    expect((await election(early.electionId))?.status).toBe('accreditation');
    expect((await election(missing.electionId))?.status).toBe('accreditation');
    expect(await auditOf(missing.electionId)).toEqual([]);
  });

  it('opens once the missing part is fixed', async () => {
    const { electionId, offices } = await createVotingElection('accreditation');
    await setTimes(electionId, fromNow(-1000), null);
    const empty = offices[1]?.id;
    await run('UPDATE candidates SET office_id = ? WHERE office_id = ?', offices[0]?.id, empty);
    await runCron();
    expect((await election(electionId))?.status).toBe('accreditation');

    await run('DELETE FROM offices WHERE id = ?', empty);
    await runCron();
    expect((await election(electionId))?.status).toBe('open');
  });
});
