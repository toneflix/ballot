import { Pagination } from '@ballot/app';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { PublicElectionParams } from '../http/public-election';
import { requireSession } from '../http/require-session';
import { errorResponses, json, PageQuerySchema, pageOf } from '../http/schemas';
import { VoterPassCookie } from '../http/voter-pass-cookie';
import { PresentVoting } from '../http/voting-presenters';
import {
  ChannelSchema,
  CodeRequestSchema,
  DecisionSchema,
  ElectionParams,
  IdReviewFormSchema,
  IdReviewSchema,
  IdReviewStatusSchema,
  OverviewSchema,
  PolicySchema,
  PolicyViewSchema,
  PublicElectionSchema,
  RosterEntrySchema,
  SentCodeSchema,
  VerifiedSchema,
} from '../http/voting-schemas';

const ChallengeParams = z.object({ challenge: z.string().min(1).max(64) });
const ReviewParams = ElectionParams.extend({ review: z.string().min(1).max(64) });
const tooMany = { description: 'Too many codes sent.', content: errorResponses[422].content };
const body = <T extends z.ZodTypeAny>(schema: T) => ({ required: true, content: { 'application/json': { schema } } });

const publicElection = createRoute({
  method: 'get',
  path: '/public/elections/{election}',
  tags: ['Voting'],
  summary: 'What a voter page needs to know about an election',
  request: { params: PublicElectionParams },
  responses: { 200: json(PublicElectionSchema, 'The election.'), 404: errorResponses[404] },
});

const requestCode = createRoute({
  method: 'post',
  path: '/public/elections/{election}/codes',
  tags: ['Voting'],
  summary: 'Send a one-time code to a listed voter',
  description:
    'The code goes to the channel the election policy picks from the contacts on file. A contact that matches nobody gets the same answer.',
  request: { params: PublicElectionParams, body: body(CodeRequestSchema) },
  responses: {
    202: json(SentCodeSchema, 'Code sent if the contact is on the list.'),
    404: errorResponses[404],
    422: errorResponses[422],
    429: tooMany,
  },
});

const resendCode = createRoute({
  method: 'post',
  path: '/public/codes/{challenge}/resend',
  tags: ['Voting'],
  summary: 'Send a fresh code, on the same channel or another contact on file',
  request: {
    params: ChallengeParams,
    body: body(z.object({ channel: ChannelSchema.optional() }).openapi('ResendRequest')),
  },
  responses: {
    202: json(SentCodeSchema, 'Code sent.'),
    404: errorResponses[404],
    422: errorResponses[422],
    429: tooMany,
  },
});

const verifyCode = createRoute({
  method: 'post',
  path: '/public/codes/{challenge}/verify',
  tags: ['Voting'],
  summary: 'Check a one-time code and start a voter pass',
  description: `Sets the HttpOnly voter pass cookie. Non-browser clients send it as the ${VoterPassCookie.HEADER} header.`,
  request: {
    params: ChallengeParams,
    body: body(
      z
        .object({
          code: z
            .string()
            .trim()
            .regex(/^\d{4,8}$/),
        })
        .openapi('CodeCheck'),
    ),
  },
  responses: { 200: json(VerifiedSchema, 'Verified.'), 401: errorResponses[401], 422: errorResponses[422] },
});

const submitIdReview = createRoute({
  method: 'post',
  path: '/public/elections/{election}/id-reviews',
  tags: ['Voting'],
  summary: 'Ask an umpire to check an uploaded ID',
  request: {
    params: PublicElectionParams,
    body: { required: true, content: { 'multipart/form-data': { schema: IdReviewFormSchema } } },
  },
  responses: {
    201: json(z.object({ review_token: z.string() }).openapi('IdReviewSubmitted'), 'Waiting for an umpire.'),
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const claimIdReview = createRoute({
  method: 'post',
  path: '/public/id-reviews/claim',
  tags: ['Voting'],
  summary: 'Check an ID review and, once approved, start a voter pass',
  request: { body: body(z.object({ token: z.string().min(1).max(200) }).openapi('IdReviewClaim')) },
  responses: {
    200: json(
      z.object({ status: IdReviewStatusSchema, expires_at: z.string().nullable() }).openapi('IdReviewOutcome'),
      'Where the review stands.',
    ),
    401: errorResponses[401],
  },
});

const getPolicy = createRoute({
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  method: 'get',
  path: '/elections/{election}/accreditation-policy',
  tags: ['Accreditation'],
  summary: "The election's verification order, fallback and window",
  request: { params: ElectionParams },
  responses: {
    200: json(PolicyViewSchema, 'The policy.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
  },
});

const setPolicy = createRoute({
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  method: 'put',
  path: '/elections/{election}/accreditation-policy',
  tags: ['Accreditation'],
  summary: "Set the election's verification order, fallback and window",
  request: { params: ElectionParams, body: body(PolicySchema) },
  responses: {
    200: json(PolicyViewSchema, 'The saved policy.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const overview = createRoute({
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  method: 'get',
  path: '/elections/{election}/accreditation/overview',
  tags: ['Accreditation'],
  summary: 'Listed, accredited and voted counts, and ID reviews waiting',
  request: { params: ElectionParams },
  responses: {
    200: json(OverviewSchema, 'The counts.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
  },
});

const roster = createRoute({
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  method: 'get',
  path: '/elections/{election}/roster',
  tags: ['Accreditation'],
  summary: 'Who is accredited and who has voted (umpires only)',
  description: 'Needs view_participation, held directly on the election. Only the day of voting is recorded.',
  request: { params: ElectionParams, query: PageQuerySchema.extend({ q: z.string().max(100).optional() }) },
  responses: {
    200: json(pageOf(RosterEntrySchema, 'RosterPage'), 'A page of the voter list.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
  },
});

const listReviews = createRoute({
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  method: 'get',
  path: '/elections/{election}/id-reviews',
  tags: ['Accreditation'],
  summary: 'The ID review queue',
  request: {
    params: ElectionParams,
    query: PageQuerySchema.extend({ status: IdReviewStatusSchema.default('pending') }),
  },
  responses: {
    200: json(pageOf(IdReviewSchema, 'IdReviewPage'), 'A page of reviews.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
  },
});

const reviewPhoto = createRoute({
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  method: 'get',
  path: '/elections/{election}/id-reviews/{review}/photo',
  tags: ['Accreditation'],
  summary: 'The uploaded ID photo',
  request: { params: ReviewParams },
  responses: {
    200: { description: 'The photo.', content: { 'image/*': { schema: z.string().openapi({ format: 'binary' }) } } },
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
  },
});

const decideReview = createRoute({
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  method: 'post',
  path: '/elections/{election}/id-reviews/{review}/decision',
  tags: ['Accreditation'],
  summary: 'Approve or reject an ID review',
  request: { params: ReviewParams, body: body(DecisionSchema) },
  responses: {
    204: { description: 'Decided.' },
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const clientIp = (header: string | undefined) => header ?? null;

export function registerAccreditationRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(publicElection, async (c) => {
    const view = await c.var.services.voting.publicElection.execute(c.var.electionId);

    return c.json(PresentVoting.publicElection(view), 200);
  });

  app.openapi(requestCode, async (c) => {
    const input = c.req.valid('json');
    const sent = await c.var.services.voting.requestCode.execute({
      electionId: c.var.electionId,
      contact: input.contact,
      memberRef: input.member_ref,
      purpose: input.purpose,
      humanToken: input.turnstile_token,
      ip: clientIp(c.req.header('CF-Connecting-IP')),
    });

    return c.json(PresentVoting.sentCode(sent), 202);
  });

  app.openapi(resendCode, async (c) => {
    const sent = await c.var.services.voting.requestCode.resend(
      c.req.valid('param').challenge,
      c.req.valid('json').channel,
    );

    return c.json(PresentVoting.sentCode(sent), 202);
  });

  app.openapi(verifyCode, async (c) => {
    const verified = await c.var.services.voting.verifyCode.execute(
      c.req.valid('param').challenge,
      c.req.valid('json').code,
    );
    VoterPassCookie.write(c, verified.token, verified.expiresAt);

    return c.json(
      {
        election_id: verified.electionId,
        purpose: verified.purpose,
        voter_name: verified.voterName,
        expires_at: verified.expiresAt,
      },
      200,
    );
  });

  app.openapi(submitIdReview, async (c) => {
    const form = c.req.valid('form');
    const { token } = await c.var.services.voting.idReviews.submit({
      electionId: c.var.electionId,
      fullName: form.full_name,
      memberRef: form.member_ref,
      contact: form.contact,
      photo: { body: await form.photo.arrayBuffer(), contentType: form.photo.type },
      humanToken: form.turnstile_token,
      ip: clientIp(c.req.header('CF-Connecting-IP')),
    });

    return c.json({ review_token: token }, 201);
  });

  app.openapi(claimIdReview, async (c) => {
    const claim = await c.var.services.voting.idReviews.claim(c.req.valid('json').token);
    if (claim.pass) {
      VoterPassCookie.write(c, claim.pass.token, claim.pass.expiresAt);
    }

    return c.json({ status: claim.status, expires_at: claim.pass?.expiresAt ?? null }, 200);
  });

  app.openapi(getPolicy, async (c) => {
    const policy = await c.var.services.voting.accreditationSettings.get(
      c.var.auth.user,
      c.req.valid('param').election,
    );

    return c.json(PresentVoting.policy(policy), 200);
  });

  app.openapi(setPolicy, async (c) => {
    const input = c.req.valid('json');
    const policy = await c.var.services.voting.accreditationSettings.set(
      c.var.auth.user,
      c.req.valid('param').election,
      {
        methods: input.methods,
        fallback: input.fallback,
        identityCheck: input.identity_check,
        startsAt: input.starts_at,
        endsAt: input.ends_at,
      },
    );

    return c.json(PresentVoting.policy(policy), 200);
  });

  app.openapi(overview, async (c) => {
    const counts = await c.var.services.voting.umpireConsole.overview(c.var.auth.user, c.req.valid('param').election);

    return c.json(PresentVoting.overview(counts), 200);
  });

  app.openapi(roster, async (c) => {
    const query = c.req.valid('query');
    const page = await c.var.services.voting.umpireConsole.roster(
      c.var.auth.user,
      c.req.valid('param').election,
      query.q,
      Pagination.request(query.limit, query.cursor),
    );

    return c.json({ items: page.items.map(PresentVoting.rosterEntry), next_cursor: page.nextCursor }, 200);
  });

  app.openapi(listReviews, async (c) => {
    const query = c.req.valid('query');
    const page = await c.var.services.voting.idReviews.list(
      c.var.auth.user,
      c.req.valid('param').election,
      query.status,
      Pagination.request(query.limit, query.cursor),
    );

    return c.json({ items: page.items.map(PresentVoting.idReview), next_cursor: page.nextCursor }, 200);
  });

  app.openapi(reviewPhoto, async (c) => {
    const { election, review } = c.req.valid('param');
    const photo = await c.var.services.voting.idReviews.photo(c.var.auth.user, election, review);

    return new Response(photo.body, {
      headers: {
        'Content-Type': photo.contentType,
        'Cache-Control': 'private, no-store',
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
      },
    }) as never;
  });

  app.openapi(decideReview, async (c) => {
    const { election, review } = c.req.valid('param');
    const decision = c.req.valid('json');
    await c.var.services.voting.idReviews.decide(
      c.var.auth.user,
      election,
      review,
      decision.approve,
      decision.note || null,
    );

    return c.body(null, 204);
  });
}
