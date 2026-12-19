import { createScheduledController, runInDurableObject } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import { domainCore } from '@ballot/adapters-cloudflare';
import { describe, expect, it } from 'vitest';
import { SAMPLE_ELECTIONS } from '../scripts/sample-data';
import worker from '../src/index';
import { castBallots, createElection, tamperTally } from './ballot-fixture';
import { api, signIn } from './helpers';

interface SignedCommitment {
  signature: string;
  commitment: {
    election_id: string;
    sequence: number;
    ballot_count: number;
    ballot_root: string | null;
    receipt_root: string | null;
    tallies: Array<{ office_id: string; candidate_id: string | null; count: number }>;
    is_final: boolean;
    published_at: string;
  };
}

async function json<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const response = await api(path, init);
  expect(response.status).toBe(200);

  return (await response.json()) as T;
}

async function runResultsCron() {
  await worker.scheduled(createScheduledController({ cron: '*/5 * * * *' }), env);
}

/** One manager session for the file: sign-in links are limited to three an hour per address. */
let managerToken: Promise<string> | null = null;
const managerSession = () => {
  managerToken ??= signIn('manager@ochs2010.test');

  return managerToken;
};

const votes = [
  { 'office-president': 'cand-a', 'office-treasurer': 'cand-h' },
  { 'office-president': 'cand-a', 'office-treasurer': null },
  { 'office-president': 'cand-b', 'office-treasurer': 'cand-h' },
];

describe('public results', () => {
  it('keeps draft elections private', async () => {
    expect((await api(`/public/elections/${SAMPLE_ELECTIONS.test}/overview`)).status).toBe(404);
  });

  it('shows turnout, live tallies and signed interim commitments while voting is open', async () => {
    const EXCO = await createElection('open');
    await castBallots(EXCO, votes);

    const overview = await json<{ ballot_count: number; public_key: string; election: { status: string } }>(
      `/public/elections/${EXCO}/overview`,
    );
    expect(overview.election.status).toBe('open');
    expect(overview.ballot_count).toBe(3);
    expect(overview.public_key).toMatch(/^[0-9a-f]{64}$/);

    const live = await json<{ tallies: unknown[]; definition: { offices: unknown[] } }>(
      `/public/elections/${EXCO}/results`,
    );
    expect(live.tallies).toHaveLength(4);
    expect(live.definition.offices).toHaveLength(4);

    await runResultsCron();
    await runResultsCron();
    const page = await json<{ items: SignedCommitment[] }>(`/public/elections/${EXCO}/commitments`);
    expect(page.items).toHaveLength(1);

    const [first] = page.items;
    expect(first?.commitment.ballot_root).toBeNull();
    expect(first?.commitment.receipt_root).toBeNull();
    expect(first?.commitment.tallies).toHaveLength(4);
    expect(
      domainCore().verifyCommitment(JSON.stringify(first?.commitment), overview.public_key, first?.signature ?? ''),
    ).toBe(true);

    expect((await api(`/public/elections/${EXCO}/ballots`)).status).toBe(404);
  });

  it('hides tallies while voting when the election shows results only after close', async () => {
    const TEST = await createElection('open', 'after_close');
    await castBallots(TEST, votes);
    await runResultsCron();

    const live = await json<{ tallies: unknown; ballot_count: number; latest: SignedCommitment }>(
      `/public/elections/${TEST}/results`,
    );
    expect(live.tallies).toBeNull();
    expect(live.ballot_count).toBe(3);
    expect(live.latest.commitment.tallies).toEqual([]);

    const { public_key } = await json<{ public_key: string }>(`/public/elections/${TEST}/overview`);
    expect(
      domainCore().verifyCommitment(JSON.stringify(live.latest.commitment), public_key, live.latest.signature),
    ).toBe(true);

    const observer = await signIn('observer@ochs2010.test');
    const official = await json<{ tallies: unknown[] }>(`/elections/${TEST}/tallies`, { token: observer });
    expect(official.tallies).toHaveLength(4);

    const officer = await signIn('officer@ochs2010.test');
    expect((await api(`/elections/${TEST}/tallies`, { token: officer })).status).toBe(403);
  });

  it('streams turnout to live viewers', async () => {
    const EXCO = await createElection('open');
    await castBallots(EXCO, [votes[0] ?? {}]);

    const response = await exports.default.fetch(
      new Request(`http://api.test/public/elections/${EXCO}/live`, { headers: { Upgrade: 'websocket' } }),
    );
    expect(response.status).toBe(101);

    const socket = response.webSocket;
    expect(socket).toBeTruthy();
    const first = new Promise<string>((resolve) =>
      socket?.addEventListener('message', (event) => resolve(String(event.data))),
    );
    socket?.accept();

    const message = JSON.parse(await first) as { ballot_count: number; tallies: unknown[] };
    expect(message.ballot_count).toBe(1);
    expect(message.tallies).toHaveLength(2);
    socket?.close();
  });
});

describe('closing and signing', () => {
  it('seals the ballot box at close so no ballot lands after the final count', async () => {
    const EXCO = await createElection('open');
    await castBallots(EXCO, votes);

    const manager = await managerSession();
    expect((await api(`/elections/${EXCO}/close`, { method: 'POST', token: manager })).status).toBe(200);

    const stub = env.BALLOT_BOX.get(env.BALLOT_BOX.idFromName(EXCO));
    const outcome = await runInDurableObject(stub, (box) =>
      box.castBallot('entry-late', '2026-12-19', { offices: [] }, []),
    );
    expect(outcome).toEqual({ status: 'closed' });
  });

  it('lets only managers close, then publishes the log, receipts and proofs', async () => {
    const EXCO = await createElection('open');
    const receipts = await castBallots(EXCO, votes);

    const umpire = await signIn('umpire1@ochs2010.test');
    expect((await api(`/elections/${EXCO}/close`, { method: 'POST', token: umpire })).status).toBe(403);

    const manager = await managerSession();
    const final = await json<SignedCommitment>(`/elections/${EXCO}/close`, { method: 'POST', token: manager });
    expect(final.commitment.is_final).toBe(true);
    expect(final.commitment.ballot_count).toBe(3);
    expect(final.commitment.receipt_root).toMatch(/^[0-9a-f]{64}$/);

    const again = await json<SignedCommitment>(`/elections/${EXCO}/close`, { method: 'POST', token: manager });
    expect(again).toEqual(final);

    const ballots = await json<{ items: Array<{ id: string; choices: unknown[]; leaf_hash: string }> }>(
      `/public/elections/${EXCO}/ballots`,
    );
    const core = domainCore();
    expect(ballots.items).toHaveLength(3);
    expect(core.merkleRoot(JSON.stringify(ballots.items.map((ballot) => ballot.leaf_hash)))).toBe(
      final.commitment.ballot_root,
    );
    for (const ballot of ballots.items) {
      expect(core.ballotLeafHash(JSON.stringify({ id: ballot.id, choices: ballot.choices }))).toBe(ballot.leaf_hash);
    }

    const recount = JSON.parse(core.recount(JSON.stringify(ballots.items))) as unknown[];
    expect(recount).toEqual(final.commitment.tallies);

    const receipt = receipts[0] ?? '';
    const check = await json<{ status: string; proof: unknown; receipt_root: string }>(
      `/public/elections/${EXCO}/receipt-checks`,
      { method: 'POST', body: JSON.stringify({ receipt: receipt.toLowerCase() }) },
    );
    expect(check.status).toBe('included');
    expect(
      core.verifyInclusion(JSON.stringify(check.proof), core.receiptHash(receipt), final.commitment.receipt_root ?? ''),
    ).toBe(true);

    const unknown = await json<{ status: string }>(`/public/elections/${EXCO}/receipt-checks`, {
      method: 'POST',
      body: JSON.stringify({ receipt: 'ZZZZ-ZZZZ-ZZZZ' }),
    });
    expect(unknown.status).toBe('not_found');

    const malformed = await json<{ status: string }>(`/public/elections/${EXCO}/receipt-checks`, {
      method: 'POST',
      body: JSON.stringify({ receipt: 'nope' }),
    });
    expect(malformed.status).toBe('malformed');
  });

  it('publishes the result once two umpires sign the reviewed root', async () => {
    const EXCO = await createElection('open');
    await castBallots(EXCO, votes);
    const manager = await managerSession();
    const final = await json<SignedCommitment>(`/elections/${EXCO}/close`, { method: 'POST', token: manager });
    const root = final.commitment.ballot_root ?? '';

    const observer = await signIn('observer@ochs2010.test');
    const denied = await api(`/elections/${EXCO}/result-signatures`, {
      method: 'POST',
      token: observer,
      body: JSON.stringify({ ballot_root: root }),
    });
    expect(denied.status).toBe(403);

    const first = await signIn('umpire1@ochs2010.test');
    const stale = await api(`/elections/${EXCO}/result-signatures`, {
      method: 'POST',
      token: first,
      body: JSON.stringify({ ballot_root: 'f'.repeat(64) }),
    });
    expect(stale.status).toBe(422);

    const one = await json<{ published: boolean }>(`/elections/${EXCO}/result-signatures`, {
      method: 'POST',
      token: first,
      body: JSON.stringify({ ballot_root: root }),
    });
    expect(one.published).toBe(false);

    const second = await signIn('umpire2@ochs2010.test');
    const two = await json<{ published: boolean; signature_count: number }>(`/elections/${EXCO}/result-signatures`, {
      method: 'POST',
      token: second,
      body: JSON.stringify({ ballot_root: root }),
    });
    expect(two.published).toBe(true);
    expect(two.signature_count).toBe(2);

    const listed = await json<{ items: Array<{ name: string }> }>(`/elections/${EXCO}/result-signatures`, {
      token: manager,
    });
    expect(listed.items.map((item) => item.name).sort()).toEqual(['Sample Umpire 1', 'Sample Umpire 2']);

    const overview = await json<{ election: { status: string }; signature_count: number }>(
      `/public/elections/${EXCO}/overview`,
    );
    expect(overview.election.status).toBe('published');
    expect(overview.signature_count).toBe(2);
  });

  it('refuses to sign a final count when the tallies disagree with the ballots', async () => {
    const TEST = await createElection('open');
    await castBallots(TEST, votes);
    await tamperTally(TEST, 'cand-b');

    const owner = await signIn('owner@ochs2010.test');
    const response = await api(`/elections/${TEST}/close`, { method: 'POST', token: owner });

    expect(response.status).toBe(409);
    const overview = await json<{ election: { status: string }; final_sequence: number | null }>(
      `/public/elections/${TEST}/overview`,
    );
    expect(overview.election.status).toBe('closed');
    expect(overview.final_sequence).toBeNull();
  });

  it('closes an election that received no ballots', async () => {
    const EMPTY = await createElection('open');
    const manager = await managerSession();

    const final = await json<SignedCommitment>(`/elections/${EMPTY}/close`, { method: 'POST', token: manager });
    expect(final.commitment.ballot_count).toBe(0);

    const ballots = await json<{ items: unknown[] }>(`/public/elections/${EMPTY}/ballots`);
    expect(ballots.items).toEqual([]);
  });
});
