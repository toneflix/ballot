import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { type Votes, writeBallots } from '../scripts/ballot-fixture';
import { SAMPLE_ELECTIONS, SAMPLE_WORKSPACES } from '../scripts/sample-data';

/**
 * Writes ballots straight into an election's ballot box using the voting track's table layout. Returns
 * the receipt codes handed to voters.
 */
export async function castBallots(electionId: string, ballots: Votes[]): Promise<string[]> {
  const stub = env.BALLOT_BOX.get(env.BALLOT_BOX.idFromName(electionId));

  return runInDurableObject(stub, (_instance, state) => writeBallots(state.storage.sql, ballots));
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
