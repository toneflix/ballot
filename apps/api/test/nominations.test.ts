import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { api, signIn } from './helpers';
import { accredit, captureNotice, createVotingElection, withPass } from './voting-fixture';

const RULES = {
  who: 'listed_voters',
  seconders_required: 2,
  per_person_per_office: 1,
  allow_self: false,
  show_public: true,
  opens_at: null,
  closes_at: null,
};

async function openNominations(electionId: string, rules: Partial<typeof RULES> = {}) {
  const manager = await signIn('manager@ochs2010.test');
  const saved = await api(`/elections/${electionId}/nomination-settings`, {
    method: 'PUT',
    token: manager,
    body: JSON.stringify({ ...RULES, ...rules }),
  });
  expect(saved.status).toBe(200);

  return manager;
}

describe('nominations', () => {
  it('runs a nomination from submission through seconds, consent and approval to a candidate', async () => {
    const { electionId, members, offices } = await createVotingElection('nomination');
    const [ada, , chi, dayo] = members;
    const president = offices[0];
    if (!ada?.email || !chi?.email || !dayo?.email || !president) throw new Error('fixture');
    const manager = await openNominations(electionId);

    const nominator = await accredit(electionId, ada, 'nominate');
    const form = await api(`/public/elections/${electionId}/nomination-form`, withPass(nominator));
    expect(await form.json()).toMatchObject({
      nominator: { name: 'Ada Obi' },
      offices: [{ title: 'President' }, { title: 'Treasurer' }],
    });

    const search = await api(`/public/elections/${electionId}/nominees?q=chi`, withPass(nominator));
    const [nominee] = ((await search.json()) as { items: Array<{ member_id: string; full_name: string }> }).items;
    expect(nominee?.full_name).toBe('Chi Eze');

    const { result: submitted, notice: inviteUrl } = await captureNotice(chi.email, () =>
      api(
        `/public/elections/${electionId}/nominations`,
        withPass(nominator, {
          method: 'POST',
          body: JSON.stringify({
            office_id: president.id,
            nominee_member_id: nominee?.member_id,
            reason: 'Kept the welfare fund honest.',
          }),
        }),
      ),
    );
    expect(submitted.status).toBe(201);
    const nomination = (await submitted.json()) as { id: string; stage: { stage: string; missing: number } };
    expect(nomination.stage).toEqual({ stage: 'awaiting_seconders', missing: 2 });

    const repeat = await api(
      `/public/elections/${electionId}/nominations`,
      withPass(nominator, {
        method: 'POST',
        body: JSON.stringify({
          office_id: president.id,
          nominee_member_id: members[3]?.memberId,
          reason: 'A second pick.',
        }),
      }),
    );
    expect(repeat.status).toBe(422);

    const selfSecond = await api(
      `/public/nominations/${nomination.id}/seconds`,
      withPass(nominator, { method: 'POST' }),
    );
    expect(selfSecond.status).toBe(422);

    for (const seconder of [dayo, members[1]]) {
      const pass = await accredit(electionId, seconder ?? (undefined as never), 'nominate');
      expect(
        (await api(`/public/nominations/${nomination.id}/seconds`, withPass(pass, { method: 'POST' }))).status,
      ).toBe(201);
    }

    const early = await api(`/elections/${electionId}/nominations/${nomination.id}/decision`, {
      method: 'POST',
      token: manager,
      body: JSON.stringify({ approve: true }),
    });
    expect(early.status).toBe(422);

    const token = new URL(inviteUrl ?? 'http://x').searchParams.get('token');
    expect(token).toBeTruthy();
    const invite = await api('/public/nomination-invitations/view', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
    expect(await invite.json()).toMatchObject({
      stage: { stage: 'awaiting_nominee' },
      reason: 'Kept the welfare fund honest.',
    });

    const accepted = await api('/public/nomination-invitations/answer', {
      method: 'POST',
      body: JSON.stringify({ token, accept: true, statement: 'I will publish the accounts every quarter.' }),
    });
    expect(await accepted.json()).toMatchObject({ stage: { stage: 'ready_for_review' }, accepted: true });

    const summary = await api(`/elections/${electionId}/nominations/summary`, { token: manager });
    expect(await summary.json()).toEqual({
      total: 1,
      waiting: 0,
      ready: 1,
      approved: 0,
      offices: [
        { id: president.id, title: 'President' },
        { id: expect.any(String), title: 'Treasurer' },
      ],
    });

    await env.DB.prepare(
      `INSERT INTO candidates (id, election_id, office_id, member_id, name, position, created_at) VALUES ('manual', ?, ?, ?, 'Chi Eze', 9, '2026-12-18T00:00:00.000Z')`,
    )
      .bind(electionId, president.id, chi.memberId)
      .run();
    const standing = await api(`/elections/${electionId}/nominations/${nomination.id}/decision`, {
      method: 'POST',
      token: manager,
      body: JSON.stringify({ approve: true }),
    });
    expect(standing.status).toBe(409);
    await env.DB.prepare(`DELETE FROM candidates WHERE id = 'manual'`).run();

    const approved = await api(`/elections/${electionId}/nominations/${nomination.id}/decision`, {
      method: 'POST',
      token: manager,
      body: JSON.stringify({ approve: true }),
    });
    expect(approved.status).toBe(204);

    const roleId = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO users (id, email, name, created_at) VALUES (?, ?, 'Chi Eze', '2026-12-18T00:00:00.000Z')`,
      ).bind(roleId, chi.email),
      env.DB.prepare(
        `INSERT INTO role_assignments (id, user_id, role, scope_type, scope_id, created_at) VALUES (?, ?, 'observer', 'election', ?, '2026-12-18T00:00:00.000Z')`,
      ).bind(roleId, roleId, electionId),
    ]);
    const blocked = await api(`/elections/${electionId}/nominations/close`, { method: 'POST', token: manager });
    expect(await blocked.json()).toMatchObject({
      candidates_added: 0,
      skipped: [{ nomination_id: nomination.id, reason: expect.stringContaining('holds a role') }],
    });
    await env.DB.prepare('DELETE FROM role_assignments WHERE id = ?').bind(roleId).run();

    const closed = await api(`/elections/${electionId}/nominations/close`, { method: 'POST', token: manager });
    expect(await closed.json()).toEqual({ candidates_added: 1, skipped: [] });
    expect((await api(`/elections/${electionId}/nominations/close`, { method: 'POST', token: manager })).status).toBe(
      200,
    );

    const candidate = await env.DB.prepare(
      'SELECT name, statement FROM candidates WHERE office_id = ? AND member_id = ?',
    )
      .bind(president.id, chi.memberId)
      .first();
    expect(candidate).toEqual({ name: 'Chi Eze', statement: 'I will publish the accounts every quarter.' });

    const added = await env.DB.prepare(
      `SELECT COUNT(*) AS total FROM audit_events WHERE action = 'candidate.added' AND payload LIKE ?`,
    )
      .bind(`%${chi.memberId}%`)
      .first();
    expect(added).toEqual({ total: 1 });

    const list = await api(`/elections/${electionId}/nominations?office=${president.id}`, { token: manager });
    expect(
      ((await list.json()) as { items: Array<{ candidate_id: string | null }> }).items[0]?.candidate_id,
    ).toBeTruthy();
  });

  it('lets anyone nominate with a name when the election allows it, but seconders still confirm', async () => {
    const { electionId, members, offices } = await createVotingElection('nomination');
    await openNominations(electionId, { who: 'anyone', seconders_required: 0 });

    const submitted = await api(`/public/elections/${electionId}/nominations`, {
      method: 'POST',
      body: JSON.stringify({
        office_id: offices[1]?.id,
        nominee_member_id: members[3]?.memberId,
        reason: 'Careful with money.',
        nominator_name: 'A friend of the set',
      }),
    });
    expect(submitted.status).toBe(201);
    const nomination = (await submitted.json()) as { id: string; nominator_name: string; stage: { stage: string } };
    expect(nomination).toMatchObject({ nominator_name: 'A friend of the set', stage: { stage: 'awaiting_nominee' } });

    expect((await api(`/public/nominations/${nomination.id}/seconds`, { method: 'POST' })).status).toBe(401);
  });

  it('requires accreditation when only accredited voters may nominate', async () => {
    const { electionId, members } = await createVotingElection('nomination');
    await openNominations(electionId, { who: 'accredited_voters' });

    const pass = await accredit(electionId, members[0] ?? (undefined as never), 'nominate');
    expect((await api(`/public/elections/${electionId}/nomination-form`, withPass(pass))).status).toBe(403);
  });

  it('keeps nominations closed until the manager opens them, and rules to election managers', async () => {
    const { electionId, members } = await createVotingElection('nomination');
    const response = await api(`/public/elections/${electionId}/codes`, {
      method: 'POST',
      body: JSON.stringify({ contact: members[0]?.email, purpose: 'nominate' }),
    });
    expect(response.status).toBe(422);

    const umpire = await signIn('umpire1@ochs2010.test');
    expect((await api(`/elections/${electionId}/nomination-settings`, { token: umpire })).status).toBe(403);
  });

  it('publishes when nominations open and close', async () => {
    const { electionId } = await createVotingElection('nomination');
    const nominationTimes = { opens_at: '2027-01-10T08:00:00Z', closes_at: '2027-01-12T08:00:00Z' };
    const saved = await api(`/elections/${electionId}/nomination-settings`, {
      method: 'PUT',
      token: await signIn('owner@ochs2010.test'),
      body: JSON.stringify({ ...RULES, ...nominationTimes }),
    });
    expect(saved.status).toBe(200);

    const election = await api(`/public/elections/${electionId}`);

    expect(await election.json()).toMatchObject({ nominations: nominationTimes });
  });
});
