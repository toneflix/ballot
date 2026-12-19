import { env } from 'cloudflare:workers';
import { expect, vi } from 'vitest';
import { SAMPLE_PEOPLE, SAMPLE_WORKSPACES, sampleId } from '../scripts/sample-data';
import { api } from './helpers';

const NOW = '2026-12-18T00:00:00.000Z';

export interface FixtureMember {
  memberId: string;
  entryId: string;
  name: string;
  email: string | null;
  phone: string | null;
  ref: string;
}

export interface VotingFixture {
  electionId: string;
  members: FixtureMember[];
  offices: Array<{ id: string; title: string; candidates: string[] }>;
}

const userId = (email: string) => sampleId(301 + SAMPLE_PEOPLE.findIndex((person) => person.email === email));

/**
 * A fresh election in the OCHS2010 workspace with five listed members, two offices and candidates,
 * and the sample manager and umpires assigned to it. Each test gets its own, so tests never share state.
 */
export async function createVotingElection(status: string): Promise<VotingFixture> {
  const tag = crypto.randomUUID().slice(0, 8);
  const electionId = crypto.randomUUID();
  const members: FixtureMember[] = [
    { name: 'Ada Obi', email: `ada.${tag}@example.com`, phone: '+2348030000001' },
    { name: 'Bayo Ade', email: null, phone: `+23480${tag.replace(/\D/g, '0').slice(0, 8)}` },
    { name: 'Chi Eze', email: `chi.${tag}@example.com`, phone: null },
    { name: 'Dayo Okon', email: `dayo.${tag}@example.com`, phone: null },
    { name: 'Efe Uche', email: null, phone: null },
  ].map((member, index) => ({
    ...member,
    memberId: crypto.randomUUID(),
    entryId: crypto.randomUUID(),
    ref: `OCHS-${tag}-${index}`,
  }));
  const offices = [
    { id: crypto.randomUUID(), title: 'President', candidates: [crypto.randomUUID(), crypto.randomUUID()] },
    { id: crypto.randomUUID(), title: 'Treasurer', candidates: [crypto.randomUUID()] },
  ];

  const statements = [
    env.DB.prepare(
      `INSERT INTO elections (id, workspace_id, title, status, opens_at, closes_at, sample, created_at) VALUES (?, ?, ?, ?, NULL, NULL, 1, ?)`,
    ).bind(electionId, SAMPLE_WORKSPACES.ochs, `Test election ${tag}`, status, NOW),
    ...members.flatMap((member) => [
      env.DB.prepare(
        'INSERT INTO members (id, workspace_id, full_name, email, phone, external_ref, sample, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
      ).bind(member.memberId, SAMPLE_WORKSPACES.ochs, member.name, member.email, member.phone, member.ref, NOW),
      env.DB.prepare(
        `INSERT INTO voter_list_entries (id, election_id, member_id, status, created_at) VALUES (?, ?, ?, 'listed', ?)`,
      ).bind(member.entryId, electionId, member.memberId, NOW),
    ]),
    ...offices.flatMap((office, position) => [
      env.DB.prepare(
        'INSERT INTO offices (id, election_id, title, seats, allow_abstain, position, created_at) VALUES (?, ?, ?, 1, 1, ?, ?)',
      ).bind(office.id, electionId, office.title, position, NOW),
      ...office.candidates.map((candidateId, index) =>
        env.DB.prepare(
          'INSERT INTO candidates (id, election_id, office_id, name, position, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        ).bind(candidateId, electionId, office.id, `Candidate ${office.title[0]}${index + 1}`, index, NOW),
      ),
    ]),
    ...['manager@ochs2010.test', 'umpire1@ochs2010.test', 'umpire2@ochs2010.test', 'officer@ochs2010.test'].map(
      (email) =>
        env.DB.prepare(
          `INSERT INTO role_assignments (id, user_id, role, scope_type, scope_id, created_at) VALUES (?, ?, ?, 'election', ?, ?)`,
        ).bind(
          crypto.randomUUID(),
          userId(email),
          SAMPLE_PEOPLE.find((person) => person.email === email)?.role ?? '',
          electionId,
          NOW,
        ),
    ),
  ];

  await env.DB.batch(statements);

  return { electionId, members, offices };
}

export async function setElectionStatus(electionId: string, status: string): Promise<void> {
  await env.DB.prepare('UPDATE elections SET status = ? WHERE id = ?').bind(status, electionId).run();
}

/** Runs `action` and returns what the log notifier printed for `to`: a code or a link. */
export async function captureNotice<T>(
  to: string,
  action: () => Promise<T>,
): Promise<{ result: T; notice: string | null }> {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});

  try {
    const result = await action();
    const line = log.mock.calls.map((call) => String(call[0])).find((text) => text.includes(`for ${to}:`));

    return { result, notice: line ? line.slice(line.lastIndexOf(': ') + 2) : null };
  } finally {
    log.mockRestore();
  }
}

export interface SentCode {
  challenge_id: string | null;
  channel: 'email' | 'sms' | null;
  sent_to: string | null;
  alternatives: Array<{ channel: string; sent_to: string }>;
  needs_id_review: boolean;
}

/** Requests a code for `contact` and returns the response with the code the notifier logged for `to`. */
export async function requestCode(electionId: string, contact: string, to: string | null, purpose = 'vote') {
  const { result, notice } = await captureNotice(to ?? '\u0000', () =>
    api(`/public/elections/${electionId}/codes`, { method: 'POST', body: JSON.stringify({ contact, purpose }) }),
  );

  return { response: result, sent: (await result.clone().json()) as SentCode, code: notice };
}

/** Verifies a code and returns the voter pass from the cookie. */
export async function verify(challengeId: string, code: string): Promise<{ response: Response; pass: string | null }> {
  const response = await api(`/public/codes/${challengeId}/verify`, { method: 'POST', body: JSON.stringify({ code }) });
  const cookie = response.headers.get('Set-Cookie') ?? '';

  return { response, pass: /ballot_voter_pass=([^;]+)/.exec(cookie)?.[1] ?? null };
}

/** Accredits a member by email or phone code and returns their voter pass. */
export async function accredit(electionId: string, member: FixtureMember, purpose = 'vote'): Promise<string> {
  const contact = member.email ?? member.phone ?? '';
  const { sent, code } = await requestCode(electionId, contact, contact, purpose);
  expect(sent.challenge_id).toBeTruthy();
  expect(code).toMatch(/^\d{6}$/);

  const { response, pass } = await verify(sent.challenge_id ?? '', code ?? '');
  expect(response.status).toBe(200);

  return pass ?? '';
}

export const withPass = (pass: string, init: RequestInit = {}) => ({
  ...init,
  headers: { ...(init.headers as Record<string, string>), 'X-Voter-Pass': pass },
});
