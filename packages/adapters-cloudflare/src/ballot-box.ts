import { DurableObject } from 'cloudflare:workers';
import { ResultsDesk, type ResultsDeskEnv } from './results/results-desk';

/** One instance per election, named by election id, holds its participation, ballots and tallies. */
export class BallotBox extends DurableObject<ResultsDeskEnv> {
  private readonly desk: ResultsDesk;

  constructor(ctx: DurableObjectState, env: ResultsDeskEnv) {
    super(ctx, env);
    this.desk = new ResultsDesk(ctx, env);
  }

  results(): ResultsDesk {
    return this.desk;
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/results/live' && request.headers.get('Upgrade') === 'websocket') {
      return this.desk.acceptViewer(url.searchParams.get('tallies') === '1');
    }

    return Response.json(
      { error: { code: 'not_implemented', message: 'Ballot box is not open yet.' } },
      { status: 501 },
    );
  }

  override webSocketClose(socket: WebSocket, code: number): void {
    this.desk.viewerClosed(socket, code);
  }
}
