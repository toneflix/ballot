import type { BallotChoice, BallotSheet } from '@ballot/app';
import { domainCore } from '../domain/domain-core';
import { WasmBallotRules } from '../domain/wasm-voting-rules';

export type CastOutcome =
  | { status: 'cast'; receipt: string }
  | { status: 'already_voted' }
  | { status: 'closed' }
  | { status: 'invalid'; reason: string };

/** Most entries one roster lookup may ask about, matching the largest API page. */
const MAX_LOOKUP = 100;

class CastRefused extends Error {
  constructor(readonly outcome: Exclude<CastOutcome, { status: 'cast' }>) {
    super(outcome.status);
  }
}

/**
 * The voting tables of one election's ballot box. Who voted (date only) and the ballots live in
 * separate tables with no shared key. They are WITHOUT ROWID tables stored in key order, and ballot
 * ids are random, so neither insertion order nor row ids can match a ballot to a voter.
 */
export class VotingDesk {
  private readonly rules = new WasmBallotRules();

  constructor(
    private readonly storage: DurableObjectStorage,
    private readonly isClosed: () => boolean,
  ) {}

  migrate(): void {
    this.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS definition (id INTEGER PRIMARY KEY CHECK (id = 1), body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS participation (entry_id TEXT PRIMARY KEY, voted_on TEXT NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS ballots (id TEXT PRIMARY KEY, choices TEXT NOT NULL, leaf_hash TEXT NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS receipts (receipt_hash TEXT PRIMARY KEY) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS tallies (office_id TEXT NOT NULL, candidate_id TEXT, count INTEGER NOT NULL DEFAULT 0);
      CREATE UNIQUE INDEX IF NOT EXISTS tallies_choice ON tallies (office_id, COALESCE(candidate_id, ''));
    `);
  }

  /**
   * Records participation, the ballot, its receipt and the tally in one transaction. The first cast
   * freezes the definition it was given; later casts are checked against the frozen one.
   */
  cast(entryId: string, votedOn: string, sheet: BallotSheet, choices: BallotChoice[]): CastOutcome {
    try {
      return this.storage.transactionSync(() => {
        if (this.isClosed()) {
          throw new CastRefused({ status: 'closed' });
        }
        if (this.hasVoted(entryId)) {
          throw new CastRefused({ status: 'already_voted' });
        }

        const frozen = this.freeze(sheet);
        const valid = this.validate(frozen, choices);
        const core = domainCore();
        const ballotId = crypto.randomUUID();
        const receipt = core.receiptCode(crypto.getRandomValues(new Uint8Array(8)));
        const sql = this.storage.sql;

        sql.exec('INSERT INTO participation (entry_id, voted_on) VALUES (?, ?)', entryId, votedOn);
        sql.exec(
          'INSERT INTO ballots (id, choices, leaf_hash) VALUES (?, ?, ?)',
          ballotId,
          JSON.stringify(valid),
          core.ballotLeafHash(JSON.stringify({ id: ballotId, choices: valid })),
        );
        sql.exec('INSERT INTO receipts (receipt_hash) VALUES (?)', core.receiptHash(receipt));
        for (const choice of valid) {
          sql.exec(
            `UPDATE tallies SET count = count + 1 WHERE office_id = ? AND COALESCE(candidate_id, '') = COALESCE(?, '')`,
            choice.office_id,
            choice.candidate_id,
          );
        }

        return { status: 'cast', receipt } as const;
      });
    } catch (error) {
      if (error instanceof CastRefused) {
        return error.outcome;
      }
      throw error;
    }
  }

  hasVoted(entryId: string): boolean {
    return this.storage.sql.exec('SELECT 1 FROM participation WHERE entry_id = ?', entryId).toArray().length > 0;
  }

  votedOn(entryIds: string[]): Record<string, string> {
    const ids = entryIds.slice(0, MAX_LOOKUP);
    if (ids.length === 0) {
      return {};
    }

    const rows = this.storage.sql
      .exec<{ entry_id: string; voted_on: string }>(
        `SELECT entry_id, voted_on FROM participation WHERE entry_id IN (${ids.map(() => '?').join(', ')})`,
        ...ids,
      )
      .toArray();

    return Object.fromEntries(rows.map((row) => [row.entry_id, row.voted_on]));
  }

  turnout(): number {
    return this.storage.sql.exec<{ total: number }>('SELECT COUNT(*) AS total FROM participation').one().total;
  }

  /** The frozen definition, writing `sheet` and a zero tally row per choice on the first cast. */
  private freeze(sheet: BallotSheet): BallotSheet {
    const sql = this.storage.sql;
    const stored = sql.exec<{ body: string }>('SELECT body FROM definition WHERE id = 1').toArray()[0];
    if (stored) {
      return JSON.parse(stored.body) as BallotSheet;
    }

    sql.exec('INSERT INTO definition (id, body) VALUES (1, ?)', JSON.stringify(sheet));
    for (const office of sheet.offices) {
      for (const candidate of office.candidates) {
        sql.exec('INSERT INTO tallies (office_id, candidate_id, count) VALUES (?, ?, 0)', office.id, candidate.id);
      }
      if (office.allow_abstain) {
        sql.exec('INSERT INTO tallies (office_id, candidate_id, count) VALUES (?, NULL, 0)', office.id);
      }
    }

    return sheet;
  }

  private validate(sheet: BallotSheet, choices: BallotChoice[]): BallotChoice[] {
    const checked = this.rules.validate(sheet, choices);
    if ('error' in checked) {
      throw new CastRefused({ status: 'invalid', reason: checked.error.kind });
    }

    return checked.ok;
  }
}
