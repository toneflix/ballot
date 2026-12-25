import type { BallotChoice, BallotSheet, CastReceipt } from './entities';

export interface BallotSheetReader {
  /** The election's offices and candidates in ballot order. */
  forElection(electionId: string): Promise<BallotSheet>;
}

export class AlreadyVotedError extends Error {}

/**
 * The per-election ballot box. It records who voted (date only) and the anonymous ballot in one
 * transaction, and refuses a second ballot for the same voter list entry.
 */
export interface BallotBox {
  cast(
    electionId: string,
    ballot: { entryId: string; votedOn: string; sheet: BallotSheet; choices: BallotChoice[] },
  ): Promise<CastReceipt>;
  /** Casts several ballots in one call. Voters who already voted are passed over. Returns how many were cast. */
  castMany(
    electionId: string,
    batch: { votedOn: string; sheet: BallotSheet; ballots: Array<{ entryId: string; choices: BallotChoice[] }> },
  ): Promise<number>;
  hasVoted(electionId: string, entryId: string): Promise<boolean>;
  /** The day each listed entry voted, for those that did. */
  votedOn(electionId: string, entryIds: string[]): Promise<Record<string, string>>;
  turnout(electionId: string): Promise<number>;
}

/** The domain rules for ballots. */
export interface BallotRules {
  validate(
    sheet: BallotSheet,
    choices: BallotChoice[],
  ): { ok: BallotChoice[] } | { error: { kind: string; office_id: string } };
}
