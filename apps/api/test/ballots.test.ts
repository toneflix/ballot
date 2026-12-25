import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { api, signIn } from './helpers';
import { accredit, createVotingElection, setElectionStatus, type VotingFixture, withPass } from './voting-fixture';

const choicesFor = (fixture: VotingFixture, pick = 0) =>
  fixture.offices.map((office) => ({ office_id: office.id, candidate_id: office.candidates[pick] ?? null }));

function cast(electionId: string, pass: string, choices: unknown) {
  return api(
    `/public/elections/${electionId}/ballots`,
    withPass(pass, { method: 'POST', body: JSON.stringify({ choices }) }),
  );
}

describe('ballot box', () => {
  it('casts one anonymous ballot per voter and returns a receipt', async () => {
    const fixture = await createVotingElection('open');
    const ada = fixture.members[0] ?? (undefined as never);
    const pass = await accredit(fixture.electionId, ada);

    const ballot = await api(`/public/elections/${fixture.electionId}/ballot`, withPass(pass));
    expect(ballot.status).toBe(200);
    const sheet = (await ballot.json()) as { offices: Array<{ title: string; candidates: unknown[] }>; voted: boolean };
    expect(sheet.offices.map((office) => office.title)).toEqual(['President', 'Treasurer']);
    expect(sheet.voted).toBe(false);

    const cast1 = await cast(fixture.electionId, pass, choicesFor(fixture));
    expect(cast1.status).toBe(201);
    expect(((await cast1.json()) as { receipt: string }).receipt).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);

    expect((await cast(fixture.electionId, pass, choicesFor(fixture))).status).toBe(401);

    const again = await accredit(fixture.electionId, ada);
    const second = await cast(fixture.electionId, again, choicesFor(fixture, 1));
    expect(second.status).toBe(403);
    expect(await second.text()).toContain('already voted');

    const stub = env.BALLOT_BOX.get(env.BALLOT_BOX.idFromName(fixture.electionId));
    await runInDurableObject(stub, (_box, state) => {
      const sql = state.storage.sql;
      const ballots = sql.exec('SELECT * FROM ballots').toArray();
      const participation = sql.exec('SELECT * FROM participation').toArray();
      const tallies = sql.exec('SELECT candidate_id, count FROM tallies WHERE count > 0').toArray();

      expect(ballots).toHaveLength(1);
      expect(Object.keys(ballots[0] ?? {}).sort()).toEqual(['choices', 'id', 'leaf_hash']);
      expect(JSON.stringify(ballots)).not.toContain(ada.entryId);
      expect(participation).toEqual([
        { entry_id: ada.entryId, voted_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
      ]);
      expect(sql.exec('SELECT COUNT(*) AS total FROM receipts').one()).toEqual({ total: 1 });
      expect(() => sql.exec('SELECT rowid FROM ballots').toArray()).toThrow();
      expect(() => sql.exec('SELECT rowid FROM participation').toArray()).toThrow();
      expect(tallies.map((row) => row.candidate_id).sort()).toEqual(
        choicesFor(fixture)
          .map((choice) => choice.candidate_id)
          .sort(),
      );
    });
  });

  it('accepts abstentions and refuses incomplete ballots', async () => {
    const fixture = await createVotingElection('open');
    const pass = await accredit(fixture.electionId, fixture.members[2] ?? (undefined as never));

    const missing = await cast(fixture.electionId, pass, choicesFor(fixture).slice(0, 1));
    expect(missing.status).toBe(422);
    expect(await missing.text()).toContain('every position');

    const abstain = fixture.offices.map((office) => ({ office_id: office.id, candidate_id: null }));
    expect((await cast(fixture.electionId, pass, abstain)).status).toBe(201);
  });

  it('refuses ballots once voting is no longer open', async () => {
    const fixture = await createVotingElection('open');
    const pass = await accredit(fixture.electionId, fixture.members[3] ?? (undefined as never));
    await setElectionStatus(fixture.electionId, 'closed');

    expect((await cast(fixture.electionId, pass, choicesFor(fixture))).status).toBe(403);
  });

  it('shows umpires the day each voter voted, and turnout to organizers', async () => {
    const fixture = await createVotingElection('open');
    const ada = fixture.members[0] ?? (undefined as never);
    await cast(fixture.electionId, await accredit(fixture.electionId, ada), choicesFor(fixture));

    const umpire = await signIn('umpire1@ochs2010.test');
    const roster = (await (await api(`/elections/${fixture.electionId}/roster`, { token: umpire })).json()) as {
      items: Array<{ full_name: string; voted_on: string | null }>;
    };
    expect(roster.items.find((entry) => entry.full_name === 'Ada Obi')?.voted_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(roster.items.filter((entry) => entry.voted_on !== null)).toHaveLength(1);

    const owner = await signIn('owner@ochs2010.test');
    const overview = await api(`/elections/${fixture.electionId}/accreditation/overview`, { token: owner });
    expect(await overview.json()).toMatchObject({ accredited: 1, voted: 1 });
  });
});
