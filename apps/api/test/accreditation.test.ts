import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { api, signIn } from './helpers';
import {
  accredit,
  captureNotice,
  createVotingElection,
  requestCode,
  setElectionStatus,
  verify,
} from './voting-fixture';

describe('accreditation by one-time code', () => {
  it('answers an unknown contact like a known one, with a code that never works', async () => {
    const { electionId } = await createVotingElection('accreditation');

    const { response, sent } = await requestCode(electionId, 'nobody@example.com', null);
    expect(response.status).toBe(202);
    expect(sent).toMatchObject({ channel: 'email', sent_to: 'n•••••@example.com', needs_id_review: false });

    const { response: check } = await verify(sent.challenge_id ?? '', '123456');
    expect(check.status).toBe(422);
    expect(await check.text()).toContain('4 attempts left');
  });

  it('refuses codes while accreditation is not open', async () => {
    const { electionId, members } = await createVotingElection('draft');

    const { response } = await requestCode(electionId, members[0]?.email ?? '', null);
    expect(response.status).toBe(422);
  });

  it('accredits a voter with the emailed code and counts down wrong attempts', async () => {
    const { electionId, members } = await createVotingElection('accreditation');
    const ada = members[0];
    if (!ada?.email) throw new Error('fixture');

    const { sent, code } = await requestCode(electionId, ada.email.toUpperCase(), ada.email);
    expect(sent).toMatchObject({ channel: 'email', sent_to: `a•••••@${ada.email.split('@')[1]}` });
    expect(sent.alternatives).toEqual([{ channel: 'sms', sent_to: '•••• 0001' }]);

    const wrong = await verify(sent.challenge_id ?? '', code === '000000' ? '111111' : '000000');
    expect(wrong.response.status).toBe(422);
    expect(await wrong.response.text()).toContain('4 attempts left');

    const right = await verify(sent.challenge_id ?? '', code ?? '');
    expect(right.response.status).toBe(200);
    expect(right.pass).toBeTruthy();
    expect(await right.response.json()).toMatchObject({ purpose: 'vote', voter_name: 'Ada Obi' });

    const reused = await verify(sent.challenge_id ?? '', code ?? '');
    expect(reused.response.status).toBe(401);

    const accreditation = await env.DB.prepare('SELECT method FROM accreditations WHERE entry_id = ?')
      .bind(ada.entryId)
      .first();
    expect(accreditation).toEqual({ method: 'email_code' });
  });

  it('finds a voter by a local phone number and falls back to SMS when no email is held', async () => {
    const { electionId, members } = await createVotingElection('accreditation');
    const bayo = members[1];
    if (!bayo?.phone) throw new Error('fixture');

    const local = `0${bayo.phone.slice(4)}`;
    const { sent, code } = await requestCode(electionId, local, bayo.phone);
    expect(sent).toMatchObject({ channel: 'sms', sent_to: `•••• ${bayo.phone.slice(-4)}`, alternatives: [] });
    expect(code).toMatch(/^\d{6}$/);
  });

  it('sends voters to an umpire when the first method is missing and fallback is off', async () => {
    const { electionId, members } = await createVotingElection('accreditation');
    const token = await signIn('manager@ochs2010.test');

    const saved = await api(`/elections/${electionId}/accreditation-policy`, {
      method: 'PUT',
      token,
      body: JSON.stringify({
        methods: ['email_code', 'id_review'],
        fallback: false,
        identity_check: 'none',
        starts_at: null,
        ends_at: null,
      }),
    });
    expect(saved.status).toBe(200);

    const election = await api(`/public/elections/${electionId}`);
    expect(await election.json()).toMatchObject({ id_review: true, identity_check: 'none' });

    const { sent } = await requestCode(electionId, members[1]?.phone ?? '', null);
    expect(sent).toMatchObject({ challenge_id: null, needs_id_review: true });
  });

  it('rejects a policy that ranks ID review before a code with fallback on', async () => {
    const { electionId } = await createVotingElection('accreditation');
    const token = await signIn('manager@ochs2010.test');

    const response = await api(`/elections/${electionId}/accreditation-policy`, {
      method: 'PUT',
      token,
      body: JSON.stringify({
        methods: ['id_review', 'email_code'],
        fallback: true,
        identity_check: 'none',
        starts_at: null,
        ends_at: null,
      }),
    });
    expect(response.status).toBe(422);
  });

  it('limits codes to three sends an hour per voter', async () => {
    const { electionId, members } = await createVotingElection('accreditation');
    const email = members[2]?.email ?? '';

    for (let send = 0; send < 3; send++) {
      expect((await requestCode(electionId, email, null)).response.status).toBe(202);
    }
    expect((await requestCode(electionId, email, null)).response.status).toBe(429);
  });

  it('resends to another contact on file', async () => {
    const { electionId, members } = await createVotingElection('accreditation');
    const ada = members[0];

    const { sent } = await requestCode(electionId, ada?.email ?? '', null);
    const { result, notice } = await captureNotice(ada?.phone ?? '', () =>
      api(`/public/codes/${sent.challenge_id}/resend`, { method: 'POST', body: JSON.stringify({ channel: 'sms' }) }),
    );
    expect(result.status).toBe(202);
    expect(notice).toMatch(/^\d{6}$/);
  });
});

describe('umpire ID review', () => {
  async function submitReview(electionId: string, fields: Record<string, string>) {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) {
      form.append(key, value);
    }
    form.append('photo', new File([new Uint8Array([0xff, 0xd8, 0xff])], 'id.jpg', { type: 'image/jpeg' }));

    return api(`/public/elections/${electionId}/id-reviews`, { method: 'POST', body: form });
  }

  it('lets an umpire approve a matched voter, who then collects a voter pass', async () => {
    const { electionId, members } = await createVotingElection('accreditation');
    const efe = members[4];

    const submitted = await submitReview(electionId, { full_name: 'Efe Uche', member_ref: efe?.ref ?? '' });
    expect(submitted.status).toBe(201);
    const { review_token } = (await submitted.json()) as { review_token: string };

    const waiting = await api('/public/id-reviews/claim', {
      method: 'POST',
      body: JSON.stringify({ token: review_token }),
    });
    expect(await waiting.json()).toEqual({ status: 'pending', expires_at: null });

    const umpire = await signIn('umpire1@ochs2010.test');
    const queue = await api(`/elections/${electionId}/id-reviews`, { token: umpire });
    const page = (await queue.json()) as {
      items: Array<{ id: string; match: { full_name: string; has_email: boolean } | null }>;
    };
    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.match).toMatchObject({ full_name: 'Efe Uche', has_email: false });

    const photo = await api(`/elections/${electionId}/id-reviews/${page.items[0]?.id}/photo`, { token: umpire });
    expect(photo.headers.get('Content-Type')).toBe('image/jpeg');

    const decided = await api(`/elections/${electionId}/id-reviews/${page.items[0]?.id}/decision`, {
      method: 'POST',
      token: umpire,
      body: JSON.stringify({ approve: true, note: 'Matches the member photo on file.' }),
    });
    expect(decided.status).toBe(204);

    const approved = await api('/public/id-reviews/claim', {
      method: 'POST',
      body: JSON.stringify({ token: review_token }),
    });
    expect((await approved.json()) as { status: string }).toMatchObject({ status: 'approved' });
    expect(approved.headers.get('Set-Cookie')).toContain('ballot_voter_pass=');
  });

  it('keeps the queue and the who-voted roster from roles that lack them', async () => {
    const { electionId } = await createVotingElection('accreditation');
    const owner = await signIn('owner@ochs2010.test');
    const observer = await signIn('observer@ochs2010.test');

    expect((await api(`/elections/${electionId}/roster`, { token: owner })).status).toBe(403);
    expect((await api(`/elections/${electionId}/id-reviews`, { token: owner })).status).toBe(403);
    expect((await api(`/elections/${electionId}/roster`, { token: observer })).status).toBe(404);
  });

  it('shows organizers the counts and umpires the roster', async () => {
    const { electionId, members } = await createVotingElection('accreditation');
    await accredit(electionId, members[0] ?? (undefined as never));

    const owner = await signIn('owner@ochs2010.test');
    const overview = await api(`/elections/${electionId}/accreditation/overview`, { token: owner });
    expect(await overview.json()).toEqual({ listed: 5, accredited: 1, voted: 0, pending_reviews: 0 });

    const umpire = await signIn('umpire2@ochs2010.test');
    const roster = await api(`/elections/${electionId}/roster?q=ada`, { token: umpire });
    expect(((await roster.json()) as { items: unknown[] }).items).toEqual([
      expect.objectContaining({ full_name: 'Ada Obi', accreditation_method: 'email_code', voted_on: null }),
    ]);

    await setElectionStatus(electionId, 'closed');
  });
});
