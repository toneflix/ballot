import { DurableObject } from 'cloudflare:workers';
import type { BallotChoice, BallotSheet } from '@ballot/app';
import { ResultsDesk, type ResultsDeskEnv } from '../results/results-desk';
import { type CastOutcome, VotingDesk } from './voting-desk';

/** One instance per election holds its participation, ballots, receipts and tallies, and signs its results. */
export class BallotBox extends DurableObject<ResultsDeskEnv> {
  private readonly voting: VotingDesk;
  private desk: ResultsDesk;

  constructor(ctx: DurableObjectState, env: ResultsDeskEnv) {
    super(ctx, env);

    this.desk = new ResultsDesk(ctx, env);
    this.voting = new VotingDesk(ctx.storage, () => this.desk.isClosed());
    ctx.blockConcurrencyWhile(async () => this.voting.migrate());
  }

  castBallot(entryId: string, votedOn: string, sheet: BallotSheet, choices: BallotChoice[]): CastOutcome {
    const outcome = this.voting.cast(entryId, votedOn, sheet, choices);

    if (outcome.status === 'cast') {
      this.desk.ballotCast();
    }

    return outcome;
  }

  castBallots(
    votedOn: string,
    sheet: BallotSheet,
    ballots: Array<{ entryId: string; choices: BallotChoice[] }>,
  ): Array<CastOutcome['status']> {
    return ballots.map((ballot) => this.castBallot(ballot.entryId, votedOn, sheet, ballot.choices).status);
  }

  hasVoted(entryId: string): boolean {
    return this.voting.hasVoted(entryId);
  }

  votedOn(entryIds: string[]): Record<string, string> {
    return this.voting.votedOn(entryIds);
  }

  /** Drops every vote, receipt, commitment and the seal, leaving the box as new. */
  async empty(): Promise<void> {
    await this.ctx.blockConcurrencyWhile(async () => {
      this.desk.disconnectViewers();
      await this.ctx.storage.deleteAll();

      this.desk = new ResultsDesk(this.ctx, this.env);
      this.voting.migrate();
    });
  }

  turnout(): number {
    return this.voting.turnout();
  }

  results(): ResultsDesk {
    return this.desk;
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/results/live' && request.headers.get('Upgrade') === 'websocket') {
      return this.desk.acceptViewer(url.searchParams.get('tallies') === '1');
    }

    return Response.json({ error: { code: 'not_found', message: 'Not found.' } }, { status: 404 });
  }

  override webSocketClose(socket: WebSocket, code: number): void {
    this.desk.viewerClosed(socket, code);
  }
}
