import { DurableObject } from 'cloudflare:workers';
import type { BallotChoice, BallotSheet } from '@ballot/app';
import { type CastOutcome, VotingDesk } from './voting-desk';

/** One instance per election holds its participation, ballots, receipts and tallies. */
export class BallotBox extends DurableObject {
  private readonly voting: VotingDesk;

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);

    this.voting = new VotingDesk(ctx.storage, () => false);
    ctx.blockConcurrencyWhile(async () => this.voting.migrate());
  }

  castBallot(entryId: string, votedOn: string, sheet: BallotSheet, choices: BallotChoice[]): CastOutcome {
    return this.voting.cast(entryId, votedOn, sheet, choices);
  }

  hasVoted(entryId: string): boolean {
    return this.voting.hasVoted(entryId);
  }

  votedOn(entryIds: string[]): Record<string, string> {
    return this.voting.votedOn(entryIds);
  }

  turnout(): number {
    return this.voting.turnout();
  }
}
