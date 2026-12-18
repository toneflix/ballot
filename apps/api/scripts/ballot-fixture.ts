import { domainCore } from '@ballot/adapters-cloudflare';

/** Offices and candidates used by the results tests and screenshots. */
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
        { id: 'cand-c', name: 'Candidate C', photo_key: null },
      ],
    },
    {
      id: 'office-vice',
      title: 'Vice President',
      seats: 1,
      allow_abstain: true,
      position: 2,
      candidates: [
        { id: 'cand-d', name: 'Candidate D', photo_key: null },
        { id: 'cand-e', name: 'Candidate E', photo_key: null },
      ],
    },
    {
      id: 'office-secretary',
      title: 'General Secretary',
      seats: 1,
      allow_abstain: true,
      position: 3,
      candidates: [
        { id: 'cand-f', name: 'Candidate F', photo_key: null },
        { id: 'cand-g', name: 'Candidate G', photo_key: null },
      ],
    },
    {
      id: 'office-treasurer',
      title: 'Treasurer',
      seats: 1,
      allow_abstain: true,
      position: 4,
      candidates: [
        { id: 'cand-h', name: 'Candidate H', photo_key: null },
        { id: 'cand-i', name: 'Candidate I', photo_key: null },
      ],
    },
  ],
};

export type Votes = Record<string, string | null>;

/**
 * Writes ballots into a ballot box's SQLite storage with the voting track's table layout, the way its
 * cast transaction does. Test and screenshot data only. Returns the receipt codes handed to voters.
 */
export function writeBallots(sql: SqlStorage, ballots: Votes[]): string[] {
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
}

/** Ballots spread over candidates by weight, so screenshots show a believable race. */
export function sampleVotes(count: number, seed = 7): Votes[] {
  let state = seed;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    return state / 2 ** 31;
  };
  const weights: Record<string, Array<[string | null, number]>> = {
    'office-president': [
      ['cand-a', 0.47],
      ['cand-b', 0.38],
      ['cand-c', 0.11],
      [null, 0.04],
    ],
    'office-vice': [
      ['cand-d', 0.42],
      ['cand-e', 0.53],
      [null, 0.05],
    ],
    'office-secretary': [
      ['cand-f', 0.59],
      ['cand-g', 0.36],
      [null, 0.05],
    ],
    'office-treasurer': [
      ['cand-h', 0.51],
      ['cand-i', 0.46],
      [null, 0.03],
    ],
  };

  return Array.from({ length: count }, () =>
    Object.fromEntries(
      Object.entries(weights).map(([office, options]) => {
        const roll = next();
        let total = 0;
        const pick =
          options.find(([, weight]) => {
            total += weight;

            return roll < total;
          }) ?? options[0];

        return [office, pick?.[0] ?? null];
      }),
    ),
  );
}
