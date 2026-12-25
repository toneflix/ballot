import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { PublicElectionParams } from '../http/public-election';
import { errorResponses, json } from '../http/schemas';
import { VoterPassCookie } from '../http/voter-pass-cookie';
import { PresentVoting } from '../http/voting-presenters';
import { CastRequestSchema, VoterBallotSchema } from '../http/voting-schemas';

const voterPass = { description: `Voter pass cookie, or the ${VoterPassCookie.HEADER} header.` };

const getBallot = createRoute({
  method: 'get',
  path: '/public/elections/{election}/ballot',
  tags: ['Voting'],
  summary: "An accredited voter's ballot",
  description: voterPass.description,
  request: { params: PublicElectionParams },
  responses: { 200: json(VoterBallotSchema, 'The ballot.'), 401: errorResponses[401], 404: errorResponses[404] },
});

const castBallot = createRoute({
  method: 'post',
  path: '/public/elections/{election}/ballots',
  tags: ['Voting'],
  summary: 'Cast a ballot',
  description: `${voterPass.description} One choice per office; a null candidate abstains. Final on submit.`,
  request: {
    params: PublicElectionParams,
    body: { required: true, content: { 'application/json': { schema: CastRequestSchema } } },
  },
  responses: {
    201: json(
      z.object({ receipt: z.string().openapi({ example: '7KQ2-M9XD-4TRB' }) }).openapi('CastReceipt'),
      'The ballot is in. The receipt proves it was counted, not how it was cast.',
    ),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

export function registerBallotRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(getBallot, async (c) => {
    const { electionId } = c.var;
    const ballot = await c.var.services.voting.castBallot.ballot(VoterPassCookie.read(c), electionId);
    const election = await c.var.services.voting.publicElection.execute(electionId);

    return c.json(
      {
        election: PresentVoting.publicElection(election),
        offices: ballot.sheet.offices.map((office) => ({
          id: office.id,
          title: office.title,
          seats: office.seats,
          allow_abstain: office.allow_abstain,
          candidates: office.candidates.map((candidate) => ({ id: candidate.id, name: candidate.name })),
        })),
        voted: ballot.voted,
      },
      200,
    );
  });

  app.openapi(castBallot, async (c) => {
    const receipt = await c.var.services.voting.castBallot.cast(
      VoterPassCookie.read(c),
      c.var.electionId,
      c.req.valid('json').choices,
    );
    VoterPassCookie.clear(c);

    return c.json(receipt, 201);
  });
}
