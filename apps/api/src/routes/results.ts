import {
  CommitmentWire,
  type ElectionOverview,
  type LiveResults,
  Pagination,
  RESULTS_VISIBILITIES,
  type ReceiptCheck,
  type ResultSignature,
  type SignedCommitment,
  type SignedResult,
} from '@ballot/app';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { PublicElectionParams } from '../http/public-election';
import { requireSession } from '../http/require-session';
import { ErrorSchema, errorResponses, json, PageQuerySchema, PermissionSchema, pageOf } from '../http/schemas';
import { BrandingSchema, presentBranding } from './branding';

const ElectionParams = z.object({ election: z.string().min(1).openapi({ description: 'Election id.' }) });

const TallyRowSchema = z
  .object({ office_id: z.string(), candidate_id: z.string().nullable(), count: z.number().int() })
  .openapi('TallyRow');

const CommitmentSchema = z
  .object({
    election_id: z.string(),
    sequence: z.number().int(),
    ballot_count: z.number().int(),
    ballot_root: z.string().nullable(),
    receipt_root: z.string().nullable(),
    tallies: z.array(TallyRowSchema),
    is_final: z.boolean(),
    published_at: z.string(),
  })
  .openapi('Commitment', {
    description:
      'Signed as canonical JSON of this object prefixed with "ballot-commitment\\n". Roots are present only on the final commitment; interim ones carry tallies only when the election shows live results.',
  });

const SignedCommitmentSchema = z
  .object({ commitment: CommitmentSchema, signature: z.string() })
  .openapi('SignedCommitment');

const BallotDefinitionSchema = z
  .object({
    offices: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        seats: z.number().int(),
        allow_abstain: z.boolean(),
        position: z.number().int(),
        candidates: z.array(z.object({ id: z.string(), name: z.string() })),
      }),
    ),
  })
  .openapi('BallotDefinition');

const ResultsOverviewSchema = z
  .object({
    election: z.object({
      id: z.string(),
      slug: z.string(),
      title: z.string(),
      status: z.enum(['nomination', 'accreditation', 'open', 'closed', 'published']),
      opens_at: z.string().nullable(),
      closes_at: z.string().nullable(),
      closed_at: z.string().nullable(),
      published_at: z.string().nullable(),
      results_visibility: z.enum(RESULTS_VISIBILITIES),
      sample: z.boolean(),
      mock: z.boolean(),
    }),
    workspace: z.object({ id: z.string(), slug: z.string(), name: z.string() }),
    branding: BrandingSchema,
    public_key: z.string().openapi({ description: "Hex Ed25519 key that signs this election's commitments." }),
    eligible: z.number().int().nullable(),
    ballot_count: z.number().int(),
    signature_count: z.number().int(),
    final_sequence: z.number().int().nullable(),
  })
  .openapi('ResultsOverview');

const LiveResultsSchema = z
  .object({
    ballot_count: z.number().int(),
    eligible: z.number().int().nullable(),
    tallies: z.array(TallyRowSchema).nullable(),
    definition: z.union([BallotDefinitionSchema, z.null()]),
    latest: z.union([SignedCommitmentSchema, z.null()]),
  })
  .openapi('LiveResults');

const PublishedBallotSchema = z
  .object({
    id: z.string(),
    choices: z.array(z.object({ office_id: z.string(), candidate_id: z.string().nullable() })),
    leaf_hash: z.string(),
  })
  .openapi('PublishedBallot');

const ReceiptCheckSchema = z
  .object({
    status: z.enum(['pending', 'malformed', 'not_found', 'included']),
    proof: z
      .object({ leaf: z.string(), index: z.number().int(), tree_size: z.number().int(), path: z.array(z.string()) })
      .nullable(),
    sequence: z.number().int().nullable(),
    receipt_root: z.string().nullable(),
  })
  .openapi('ReceiptCheck');

const ResultSignatureSchema = z
  .object({
    user_id: z.string(),
    name: z.string(),
    sequence: z.number().int(),
    ballot_root: z.string(),
    signed_at: z.string(),
  })
  .openapi('ResultSignature');

const Wire = {
  commitment: (signed: SignedCommitment) => ({
    signature: signed.signature,
    commitment: CommitmentWire.toDomain(signed.commitment),
  }),

  overview: (view: ElectionOverview) => {
    const { election, workspace } = view.found;

    return {
      election: {
        id: election.id,
        slug: election.slug,
        title: election.title,
        status: election.status as 'nomination' | 'accreditation' | 'open' | 'closed' | 'published',
        opens_at: election.opensAt,
        closes_at: election.closesAt,
        closed_at: view.found.closedAt,
        published_at: view.found.publishedAt,
        results_visibility: view.found.resultsVisibility,
        sample: election.sample,
        mock: election.mock,
      },
      workspace: { id: workspace.id, slug: workspace.slug, name: workspace.name },
      branding: presentBranding(view.branding),
      public_key: view.publicKey,
      eligible: view.eligible,
      ballot_count: view.ballotCount,
      signature_count: view.signatureCount,
      final_sequence: view.found.finalSequence,
    };
  },

  live: (results: LiveResults) => ({
    ballot_count: results.ballotCount,
    eligible: results.eligible,
    tallies: results.tallies?.map(CommitmentWire.tally) ?? null,
    definition: results.definition && {
      offices: results.definition.offices.map((office) => ({
        id: office.id,
        title: office.title,
        seats: office.seats,
        allow_abstain: office.allowAbstain,
        position: office.position,
        candidates: office.candidates.map((candidate) => ({ id: candidate.id, name: candidate.name })),
      })),
    },
    latest: results.latest && Wire.commitment(results.latest),
  }),

  receipt: (check: ReceiptCheck) =>
    check.status === 'included'
      ? {
          status: check.status,
          proof: {
            leaf: check.proof.receiptHash,
            index: check.proof.index,
            tree_size: check.proof.treeSize,
            path: check.proof.path,
          },
          sequence: check.proof.sequence,
          receipt_root: check.proof.receiptRoot,
        }
      : { status: check.status, proof: null, sequence: null, receipt_root: null },

  signature: (signature: ResultSignature) => ({
    user_id: signature.userId,
    name: signature.userName,
    sequence: signature.sequence,
    ballot_root: signature.ballotRoot,
    signed_at: signature.signedAt,
  }),

  signed: (result: SignedResult) => ({ published: result.published, signature_count: result.signatureCount }),
};

const publicRoute = <P extends string>(path: P, summary: string) => ({
  method: 'get' as const,
  path,
  tags: ['Results'],
  summary,
});

const overview = createRoute({
  ...publicRoute('/public/elections/{election}/overview', 'Results overview: turnout, branding and the signing key'),
  request: { params: PublicElectionParams },
  responses: { 200: json(ResultsOverviewSchema, 'The election.'), 404: errorResponses[404] },
});

const live = createRoute({
  ...publicRoute('/public/elections/{election}/results', 'Turnout, tallies when shown, and the latest commitment'),
  request: { params: PublicElectionParams },
  responses: { 200: json(LiveResultsSchema, 'Current results.'), 404: errorResponses[404] },
});

const feed = createRoute({
  ...publicRoute('/public/elections/{election}/live', 'WebSocket feed of turnout and tallies'),
  description:
    'Upgrade to a WebSocket. Each message is JSON: ballot_count, tallies (null when hidden), latest_sequence, closed.',
  request: { params: PublicElectionParams },
  responses: {
    101: { description: 'Switching to a WebSocket.' },
    404: errorResponses[404],
    426: { description: 'Send an Upgrade: websocket request.' },
  },
});

const commitments = createRoute({
  ...publicRoute('/public/elections/{election}/commitments', 'Signed commitments, oldest first'),
  request: { params: PublicElectionParams, query: PageQuerySchema },
  responses: {
    200: json(pageOf(SignedCommitmentSchema, 'SignedCommitmentPage'), 'A page of commitments.'),
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const ballots = createRoute({
  ...publicRoute('/public/elections/{election}/ballots', 'The anonymous ballot log, after close'),
  request: { params: PublicElectionParams, query: PageQuerySchema },
  responses: {
    200: json(pageOf(PublishedBallotSchema, 'PublishedBallotPage'), 'A page of ballots in id order.'),
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const receipts = createRoute({
  ...publicRoute('/public/elections/{election}/receipts', 'Receipt hashes, sorted, after close'),
  request: { params: PublicElectionParams, query: PageQuerySchema },
  responses: {
    200: json(pageOf(z.string(), 'ReceiptHashPage'), 'A page of receipt hashes in order.'),
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const receiptCheck = createRoute({
  method: 'post',
  path: '/public/elections/{election}/receipt-checks',
  tags: ['Results'],
  summary: 'Checks that a receipt is in the final receipt set',
  request: {
    params: PublicElectionParams,
    body: { content: { 'application/json': { schema: z.object({ receipt: z.string().max(40) }) } } },
  },
  responses: {
    200: json(ReceiptCheckSchema, 'The outcome, with an inclusion proof.'),
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const officialTallies = createRoute({
  tags: ['Results'],
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  method: 'get',
  path: '/elections/{election}/tallies',
  summary: 'Tallies during voting, for roles that may watch them',
  request: { params: ElectionParams },
  responses: {
    200: json(LiveResultsSchema, 'Current results, with tallies.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
  },
});

const close = createRoute({
  tags: ['Results'],
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  method: 'post',
  path: '/elections/{election}/close',
  summary: 'Closes voting now and signs the final commitment',
  request: { params: ElectionParams },
  responses: {
    200: json(SignedCommitmentSchema, 'The final commitment.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    409: {
      description: 'The tallies disagree with the ballots; nothing was signed.',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    422: errorResponses[422],
  },
});

const listSignatures = createRoute({
  tags: ['Results'],
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  method: 'get',
  path: '/elections/{election}/result-signatures',
  summary: 'Umpires who signed the final result',
  request: { params: ElectionParams, query: PageQuerySchema },
  responses: {
    200: json(pageOf(ResultSignatureSchema, 'ResultSignaturePage'), 'A page of signatures.'),
    401: errorResponses[401],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const resultPermissions = createRoute({
  tags: ['Results'],
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  method: 'get',
  path: '/elections/{election}/result-permissions',
  summary: 'What the signed-in user may do with these results',
  request: { params: ElectionParams },
  responses: {
    200: json(z.object({ permissions: z.array(PermissionSchema) }).openapi('ResultPermissions'), 'The permissions.'),
    401: errorResponses[401],
    404: errorResponses[404],
  },
});

const sign = createRoute({
  tags: ['Results'],
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  method: 'post',
  path: '/elections/{election}/result-signatures',
  summary: 'Signs the final result as an umpire',
  description: 'Pass the ballot root you reviewed; signing fails if the final commitment differs from it.',
  request: {
    params: ElectionParams,
    body: { content: { 'application/json': { schema: z.object({ ballot_root: z.string().length(64) }) } } },
  },
  responses: {
    200: json(
      z.object({ published: z.boolean(), signature_count: z.number().int() }).openapi('SignedResult'),
      'How many umpires have signed, and whether the result is now official.',
    ),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const visibility = createRoute({
  tags: ['Results'],
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  method: 'put',
  path: '/elections/{election}/results-visibility',
  summary: 'Chooses whether tallies show while voting is open',
  request: {
    params: ElectionParams,
    body: { content: { 'application/json': { schema: z.object({ visibility: z.enum(RESULTS_VISIBILITIES) }) } } },
  },
  responses: {
    204: { description: 'Saved.' },
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

export function registerResultsRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(overview, async (c) => {
    const view = await c.var.services.getElectionOverview.execute(c.var.electionId);

    return c.json(Wire.overview(view), 200);
  });

  app.openapi(live, async (c) => {
    const results = await c.var.services.getLiveResults.execute(c.var.electionId);

    return c.json(Wire.live(results), 200);
  });

  app.openapi(feed, async (c) => {
    if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') {
      return c.json({ error: { code: 'upgrade_required', message: 'Connect with a WebSocket.' } }, 426);
    }

    return c.var.services.watchResults.execute(c.var.electionId) as never;
  });

  app.openapi(commitments, async (c) => {
    const { limit, cursor } = c.req.valid('query');
    const page = await c.var.services.listCommitments.execute(c.var.electionId, Pagination.request(limit, cursor));

    return c.json({ items: page.items.map(Wire.commitment), next_cursor: page.nextCursor }, 200);
  });

  app.openapi(ballots, async (c) => {
    const { limit, cursor } = c.req.valid('query');
    const page = await c.var.services.listPublishedBallots.execute(c.var.electionId, Pagination.request(limit, cursor));
    const items = page.items.map((ballot) => ({
      id: ballot.id,
      choices: ballot.choices.map((choice) => ({ office_id: choice.officeId, candidate_id: choice.candidateId })),
      leaf_hash: ballot.leafHash,
    }));

    return c.json({ items, next_cursor: page.nextCursor }, 200);
  });

  app.openapi(receipts, async (c) => {
    const { limit, cursor } = c.req.valid('query');
    const page = await c.var.services.listPublishedReceipts.execute(
      c.var.electionId,
      Pagination.request(limit, cursor),
    );

    return c.json({ items: page.items, next_cursor: page.nextCursor }, 200);
  });

  app.openapi(receiptCheck, async (c) => {
    const check = await c.var.services.checkReceipt.execute(c.var.electionId, c.req.valid('json').receipt);

    return c.json(Wire.receipt(check), 200);
  });

  app.openapi(officialTallies, async (c) => {
    const results = await c.var.services.getOfficialTallies.execute(c.var.auth.user, c.req.valid('param').election);

    return c.json(Wire.live(results), 200);
  });

  app.openapi(close, async (c) => {
    const final = await c.var.services.closeElection.execute(c.var.auth.user, c.req.valid('param').election);

    return c.json(Wire.commitment(final), 200);
  });

  app.openapi(listSignatures, async (c) => {
    const { limit, cursor } = c.req.valid('query');
    const page = await c.var.services.listResultSignatures.execute(
      c.var.auth.user,
      c.req.valid('param').election,
      Pagination.request(limit, cursor),
    );

    return c.json({ items: page.items.map(Wire.signature), next_cursor: page.nextCursor }, 200);
  });

  app.openapi(resultPermissions, async (c) => {
    const permissions = await c.var.services.resultPermissions.execute(c.var.auth.user, c.req.valid('param').election);

    return c.json({ permissions }, 200);
  });

  app.openapi(sign, async (c) => {
    const result = await c.var.services.signResult.execute(
      c.var.auth.user,
      c.req.valid('param').election,
      c.req.valid('json').ballot_root,
    );

    return c.json(Wire.signed(result), 200);
  });

  app.openapi(visibility, async (c) => {
    await c.var.services.setResultsVisibility.execute(
      c.var.auth.user,
      c.req.valid('param').election,
      c.req.valid('json').visibility,
    );

    return c.body(null, 204);
  });
}
