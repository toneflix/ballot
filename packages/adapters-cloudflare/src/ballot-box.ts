import { DurableObject } from 'cloudflare:workers';

/** One instance per election holds its participation, ballots and tallies. */
export class BallotBox extends DurableObject {
  override async fetch(): Promise<Response> {
    return Response.json(
      { error: { code: 'not_implemented', message: 'Ballot box is not open yet.' } },
      { status: 501 },
    );
  }
}
