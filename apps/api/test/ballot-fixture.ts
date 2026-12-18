import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { domainCore } from '@ballot/adapters-cloudflare';
import { SAMPLE_ELECTIONS, SAMPLE_WORKSPACES } from '../scripts/sample-data';

/** Offices and candidates used by the results tests. */
export const DEFINITION = {
  offices: [
    {
      id: 'office-president',
      title: 'President',
      seats: 1,
      allow_abstain: true,
      position: 1,
      candidates: [
        { id: 'cand-a', name: 'Candidate A', photo_key: null },
        { id: 'cand-b', name: 'Candidate B', photo_key: null },
      ],
    },
    {
      id: 'office-treasurer',
      title: 'Treasurer',
      seats: 1,
      allow_abstain: true,
      position: 2,
      candidates: [{ id: 'cand-c', name: 'Candidate C', photo_key: null }],
    },
  ],
};

export type Votes = Record<string, string | null>;

/**
 * Writes ballots straight into an election's ballot box using the voting track's table layout, the way
 * its cast transaction does. Returns the receipt codes handed to voters.
 */
export async function castBallots(electionId: string, ballots: Votes[]): Promise<string[]> {
  const stub = env.BALLOT_BOX.get(env.BALLOT_BOX.idFromName(electionId));

  return runInDurableObject(stub, (_instance, state) => {
    const sql = state.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS definition (id INTEGER PRIMARY KEY CHECK (id = 1), body TEXT)');
    sql.exec('CREATE TABLE IF NOT EXISTS ballots (id TEXT PRIMARY KEY, choices TEXT, leaf_hash TEXT)');
    sql.exec('CREATE TABLE IF NOT EXISTS receipts (receipt_hash TEXT PRIMARY KEY)');
    sql.exec('CREATE TABLE IF NOT EXISTS tallies (office_id TEXT, candidate_id TEXT, count INTEGER)');
    sql.exec('INSERT OR IGNORE INTO definition (id, body) VALUES (1, ?)', JSON.stringify(DEFINITION));

    const core = domainCore();
    const receipts: string[] = [];

    for (const votes of ballots) {
      const id = crypto.randomUUID();
      const choices = Object.entries(votes)
        .map(([office_id, candidate_id]) => ({ office_id, candidate_id }))
        .sort((a, b) => a.office_id.localeCompare(b.office_id));
      const receipt = core.receiptCode(crypto.getRandomValues(new Uint8Array(8)));

      sql.exec(
        'INSERT INTO ballots (id, choices, leaf_hash) VALUES (?, ?, ?)',
        id,
        JSON.stringify(choices),
        core.ballotLeafHash(JSON.stringify({ id, choices })),
      );
      sql.exec('INSERT INTO receipts (receipt_hash) VALUES (?)', core.receiptHash(receipt));
      for (const choice of choices) {
        const updated = sql.exec(
          'UPDATE tallies SET count = count + 1 WHERE office_id = ? AND candidate_id IS ?',
          choice.office_id,
          choice.candidate_id,
        ).rowsWritten;
        if (updated === 0) {
          sql.exec(
            'INSERT INTO tallies (office_id, candidate_id, count) VALUES (?, ?, 1)',
            choice.office_id,
            choice.candidate_id,
          );
        }
      }
      receipts.push(receipt);
    }

    return receipts;
  });
}

/** Bumps one tally without a ballot, as a tampered box would. */
export async function tamperTally(electionId: string, candidateId: string): Promise<void> {
  const stub = env.BALLOT_BOX.get(env.BALLOT_BOX.idFromName(electionId));

  await runInDurableObject(stub, (_instance, state) => {
    state.storage.sql.exec('UPDATE tallies SET count = count + 5 WHERE candidate_id = ?', candidateId);
  });
}

/** A fresh election in the sample workspace with the same election roles as the sample exco election. */
export async function createElection(status: string, visibility = 'live'): Promise<string> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO elections (id, workspace_id, title, status, results_visibility, sample, created_at)
       VALUES (?1, ?2, 'Results test', ?3, ?4, 1, ?5)`,
    ).bind(id, SAMPLE_WORKSPACES.ochs, status, visibility, now),
    env.DB.prepare(
      `INSERT INTO role_assignments (id, user_id, role, scope_type, scope_id, granted_by, created_at)
       SELECT lower(hex(randomblob(16))), user_id, role, 'election', ?1, NULL, ?2
         FROM role_assignments WHERE scope_type = 'election' AND scope_id = ?3`,
    ).bind(id, now, SAMPLE_ELECTIONS.exco),
  ]);

  return id;
}
