// Local screenshot runs only: the API Worker plus one route that drops sample ballots into a ballot box.
// Start it with `wrangler dev scripts/fixture-worker.ts`; it is never deployed.

import { BallotBox as ResultsBallotBox } from '@ballot/adapters-cloudflare';
import type { Bindings } from '../src/env';
import api from '../src/index';
import { sampleVotes, writeBallots } from './ballot-fixture';

export class BallotBox extends ResultsBallotBox {
  castSample(count: number, seed: number): string[] {
    return writeBallots(this.ctx.storage.sql, sampleVotes(count, seed));
  }
}

export default {
  ...api,
  async fetch(request: Request, env: Bindings, ctx: ExecutionContext) {
    const url = new URL(request.url);
    if (url.pathname !== '/__fixtures/ballots' || env.ENVIRONMENT !== 'development') {
      return api.fetch(request, env, ctx);
    }

    const election = url.searchParams.get('election') ?? '';
    const count = Number(url.searchParams.get('count') ?? 0);
    const stub = env.BALLOT_BOX.get(env.BALLOT_BOX.idFromName(election)) as unknown as BallotBox;

    const receipts = await stub.castSample(count, Number(url.searchParams.get('seed') ?? 7));

    return Response.json({ cast: receipts.length, receipt: receipts[0] ?? null });
  },
} satisfies ExportedHandler<Bindings>;
