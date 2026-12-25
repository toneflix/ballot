import type { BallotBox as BallotBoxPort, BallotChoice, BallotSheet, CastReceipt } from '@ballot/app';
import { AlreadyVotedError, ForbiddenError, InvalidInputError } from '@ballot/app';
import type { BallotBox } from './ballot-box';

/** Reaches each election's ballot box Durable Object, named by the election id. */
export class DurableBallotBox implements BallotBoxPort {
  constructor(private readonly namespace: DurableObjectNamespace<BallotBox>) {}

  async cast(
    electionId: string,
    ballot: { entryId: string; votedOn: string; sheet: BallotSheet; choices: BallotChoice[] },
  ): Promise<CastReceipt> {
    const outcome = await this.box(electionId).castBallot(ballot.entryId, ballot.votedOn, ballot.sheet, ballot.choices);

    switch (outcome.status) {
      case 'cast':
        return { receipt: outcome.receipt };
      case 'already_voted':
        throw new AlreadyVotedError();
      case 'closed':
        throw new ForbiddenError('Voting has closed for this election.');
      case 'invalid':
        throw new InvalidInputError('This ballot has changed. Reload and try again.');
    }
  }

  async castMany(
    electionId: string,
    batch: { votedOn: string; sheet: BallotSheet; ballots: Array<{ entryId: string; choices: BallotChoice[] }> },
  ): Promise<number> {
    const statuses = await this.box(electionId).castBallots(batch.votedOn, batch.sheet, batch.ballots);
    if (statuses.includes('closed')) {
      throw new ForbiddenError('Voting has closed for this election.');
    }
    if (statuses.includes('invalid')) {
      throw new InvalidInputError('This ballot has changed. Reload and try again.');
    }

    return statuses.filter((status) => status === 'cast').length;
  }

  hasVoted(electionId: string, entryId: string): Promise<boolean> {
    return this.box(electionId).hasVoted(entryId);
  }

  votedOn(electionId: string, entryIds: string[]): Promise<Record<string, string>> {
    return this.box(electionId).votedOn(entryIds);
  }

  turnout(electionId: string): Promise<number> {
    return this.box(electionId).turnout();
  }

  private box(electionId: string) {
    return this.namespace.get(this.namespace.idFromName(electionId));
  }
}
