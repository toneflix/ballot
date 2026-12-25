import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { Present } from '../http/presenters';
import { requireSession } from '../http/require-session';
import { ElectionSummarySchema, errorResponses, json } from '../http/schemas';
import {
  CandidateChangesSchema,
  CandidateInputSchema,
  CandidateParams,
  CandidateSchema,
  ElectionDetailsSchema,
  ElectionParams,
  ElectionPresent,
  ElectionStageSchema,
  ElectionViewSchema,
  OfficeInputSchema,
  OfficeParams,
  OfficeSchema,
  OfficeWithCandidatesSchema,
  StagesAheadSchema,
} from './elections-shapes';

const session = { security: [{ session: [] }], middleware: [requireSession] };
const body = <T extends z.ZodTypeAny>(schema: T) => ({
  required: true,
  content: { 'application/json': { schema } },
});
const changeErrors = {
  401: errorResponses[401],
  403: errorResponses[403],
  404: errorResponses[404],
  409: errorResponses[409],
  422: errorResponses[422],
};

const createElection = createRoute({
  method: 'post',
  path: '/workspaces/{workspace}/elections',
  tags: ['Elections'],
  summary: 'Create a draft election',
  ...session,
  request: {
    params: z.object({ workspace: z.string().min(1).openapi({ description: 'Workspace id or slug.' }) }),
    body: body(ElectionDetailsSchema),
  },
  responses: {
    201: json(z.object({ election: ElectionSummarySchema }).openapi('ElectionCreated'), 'The new election.'),
    ...changeErrors,
  },
});

const getElection = createRoute({
  method: 'get',
  path: '/elections/{election}',
  tags: ['Elections'],
  summary: 'An election, what the user may do in it, and its counts',
  ...session,
  request: { params: ElectionParams },
  responses: { 200: json(ElectionViewSchema, 'The election.'), 401: errorResponses[401], 404: errorResponses[404] },
});

const updateElection = createRoute({
  method: 'patch',
  path: '/elections/{election}',
  tags: ['Elections'],
  summary: 'Edit an election’s title and voting window',
  ...session,
  request: { params: ElectionParams, body: body(ElectionDetailsSchema) },
  responses: {
    200: json(z.object({ election: ElectionSummarySchema }).openapi('ElectionUpdated'), 'The election.'),
    ...changeErrors,
  },
});

const listStages = createRoute({
  method: 'get',
  path: '/elections/{election}/stages',
  tags: ['Elections'],
  summary: 'The stages still ahead and what each one needs before it can open',
  ...session,
  request: { params: ElectionParams },
  responses: {
    200: json(StagesAheadSchema, 'The later stages, in order. Empty once voting has opened.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
  },
});

const openStage = createRoute({
  method: 'post',
  path: '/elections/{election}/stages',
  tags: ['Elections'],
  summary: 'Open nominations, accreditation or voting',
  description:
    'Elections only move forward. Voting also opens by itself at the election’s opening time once the election has left draft and nothing blocks it. Opening voting early moves the opening time to now.',
  ...session,
  request: { params: ElectionParams, body: body(z.object({ stage: ElectionStageSchema }).openapi('OpenStage')) },
  responses: {
    200: json(z.object({ election: ElectionSummarySchema }).openapi('StageOpened'), 'The election.'),
    ...changeErrors,
  },
});

const getBallot = createRoute({
  method: 'get',
  path: '/elections/{election}/ballot',
  tags: ['Elections'],
  summary: 'Offices and candidates in ballot order',
  description: 'Not paginated: an election holds at most 50 offices of up to 50 candidates.',
  ...session,
  request: { params: ElectionParams },
  responses: {
    200: json(z.object({ offices: z.array(OfficeWithCandidatesSchema) }).openapi('Ballot'), 'The ballot.'),
    401: errorResponses[401],
    404: errorResponses[404],
  },
});

const addOffice = createRoute({
  method: 'post',
  path: '/elections/{election}/offices',
  tags: ['Elections'],
  summary: 'Add an office to the ballot',
  ...session,
  request: { params: ElectionParams, body: body(OfficeInputSchema) },
  responses: { 201: json(z.object({ office: OfficeSchema }).openapi('OfficeSaved'), 'The office.'), ...changeErrors },
});

const updateOffice = createRoute({
  method: 'patch',
  path: '/offices/{office}',
  tags: ['Elections'],
  summary: 'Edit an office',
  ...session,
  request: { params: OfficeParams, body: body(OfficeInputSchema) },
  responses: { 200: json(z.object({ office: OfficeSchema }), 'The office.'), ...changeErrors },
});

const removeOffice = createRoute({
  method: 'delete',
  path: '/offices/{office}',
  tags: ['Elections'],
  summary: 'Remove an office and its candidates',
  ...session,
  request: { params: OfficeParams },
  responses: { 204: { description: 'Removed.' }, ...changeErrors },
});

const addCandidate = createRoute({
  method: 'post',
  path: '/elections/{election}/candidates',
  tags: ['Elections'],
  summary: 'Add a candidate under an office',
  description: 'A registry member cannot stand twice for one office, nor while holding a role in the election.',
  ...session,
  request: { params: ElectionParams, body: body(CandidateInputSchema) },
  responses: {
    201: json(z.object({ candidate: CandidateSchema }).openapi('CandidateSaved'), 'The candidate.'),
    ...changeErrors,
  },
});

const updateCandidate = createRoute({
  method: 'patch',
  path: '/candidates/{candidate}',
  tags: ['Elections'],
  summary: 'Edit a candidate',
  ...session,
  request: { params: CandidateParams, body: body(CandidateChangesSchema) },
  responses: { 200: json(z.object({ candidate: CandidateSchema }), 'The candidate.'), ...changeErrors },
});

const removeCandidate = createRoute({
  method: 'delete',
  path: '/candidates/{candidate}',
  tags: ['Elections'],
  summary: 'Remove a candidate',
  ...session,
  request: { params: CandidateParams },
  responses: { 204: { description: 'Removed.' }, ...changeErrors },
});

const setCandidatePhoto = createRoute({
  method: 'put',
  path: '/candidates/{candidate}/photo',
  tags: ['Elections'],
  summary: 'Upload a candidate photo (PNG, JPEG or WebP, up to 1 MB)',
  ...session,
  request: {
    params: CandidateParams,
    body: {
      required: true,
      content: {
        'image/png': { schema: z.string().openapi({ format: 'binary' }) },
        'image/jpeg': { schema: z.string().openapi({ format: 'binary' }) },
        'image/webp': { schema: z.string().openapi({ format: 'binary' }) },
      },
    },
  },
  responses: { 200: json(z.object({ candidate: CandidateSchema }), 'The candidate.'), ...changeErrors },
});

const getCandidatePhoto = createRoute({
  method: 'get',
  path: '/candidates/{candidate}/photo',
  tags: ['Elections'],
  summary: 'A candidate’s photo. Public, like the ballot.',
  request: { params: CandidateParams },
  responses: {
    200: { description: 'The photo.', content: { 'image/*': { schema: z.string().openapi({ format: 'binary' }) } } },
    404: errorResponses[404],
  },
});

const details = (input: z.infer<typeof ElectionDetailsSchema>) => ({
  title: input.title,
  opensAt: input.opens_at ?? null,
  closesAt: input.closes_at ?? null,
});

const office = (input: z.infer<typeof OfficeInputSchema>) => ({
  title: input.title,
  seats: input.seats,
  allowAbstain: input.allow_abstain,
});

export function registerElectionRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(createElection, async (c) => {
    const election = await c.var.services.createElection.execute(
      c.var.auth.user,
      c.req.valid('param').workspace,
      details(c.req.valid('json')),
    );

    return c.json({ election: Present.election(election) }, 201);
  });

  app.openapi(getElection, async (c) => {
    const view = await c.var.services.getElection.execute(c.var.auth.user, c.req.valid('param').election);

    return c.json(ElectionPresent.view(view), 200);
  });

  app.openapi(updateElection, async (c) => {
    const election = await c.var.services.updateElection.execute(
      c.var.auth.user,
      c.req.valid('param').election,
      details(c.req.valid('json')),
    );

    return c.json({ election: Present.election(election) }, 200);
  });

  app.openapi(listStages, async (c) => {
    const stages = await c.var.services.moveElectionStage.ahead(c.var.auth.user, c.req.valid('param').election);

    return c.json({ stages }, 200);
  });

  app.openapi(openStage, async (c) => {
    const election = await c.var.services.moveElectionStage.execute(
      c.var.auth.user,
      c.req.valid('param').election,
      c.req.valid('json').stage,
    );

    return c.json({ election: Present.election(election) }, 200);
  });

  app.openapi(getBallot, async (c) => {
    const offices = await c.var.services.getBallot.execute(c.var.auth.user, c.req.valid('param').election);

    return c.json({ offices: offices.map(ElectionPresent.officeWithCandidates) }, 200);
  });

  app.openapi(addOffice, async (c) => {
    const saved = await c.var.services.manageOffices.add(
      c.var.auth.user,
      c.req.valid('param').election,
      office(c.req.valid('json')),
    );

    return c.json({ office: ElectionPresent.office(saved) }, 201);
  });

  app.openapi(updateOffice, async (c) => {
    const saved = await c.var.services.manageOffices.update(
      c.var.auth.user,
      c.req.valid('param').office,
      office(c.req.valid('json')),
    );

    return c.json({ office: ElectionPresent.office(saved) }, 200);
  });

  app.openapi(removeOffice, async (c) => {
    await c.var.services.manageOffices.remove(c.var.auth.user, c.req.valid('param').office);

    return c.body(null, 204);
  });

  app.openapi(addCandidate, async (c) => {
    const input = c.req.valid('json');
    const candidate = await c.var.services.addCandidate.execute(c.var.auth.user, {
      electionId: c.req.valid('param').election,
      officeId: input.office_id,
      memberId: input.member_id,
      name: input.name,
      statement: input.statement,
    });

    return c.json({ candidate: ElectionPresent.candidate(candidate) }, 201);
  });

  app.openapi(updateCandidate, async (c) => {
    const input = c.req.valid('json');
    const candidate = await c.var.services.manageCandidates.update(c.var.auth.user, c.req.valid('param').candidate, {
      name: input.name,
      statement: input.statement ?? null,
    });

    return c.json({ candidate: ElectionPresent.candidate(candidate) }, 200);
  });

  app.openapi(removeCandidate, async (c) => {
    await c.var.services.manageCandidates.remove(c.var.auth.user, c.req.valid('param').candidate);

    return c.body(null, 204);
  });

  app.openapi(setCandidatePhoto, async (c) => {
    const candidate = await c.var.services.manageCandidates.setPhoto(
      c.var.auth.user,
      c.req.valid('param').candidate,
      await c.req.arrayBuffer(),
      (c.req.header('Content-Type') ?? '').split(';')[0]?.trim() ?? '',
    );

    return c.json({ candidate: ElectionPresent.candidate(candidate) }, 200);
  });

  app.openapi(getCandidatePhoto, async (c) => {
    const photo = await c.var.services.manageCandidates.photo(c.req.valid('param').candidate);

    return c.body(photo.body, 200, {
      'Content-Type': photo.contentType,
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    });
  });
}
