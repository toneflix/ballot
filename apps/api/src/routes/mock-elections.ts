import { CreateMockElection, MOCK_STAGES, RunMockElection } from '@ballot/app';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { Present } from '../http/presenters';
import { requireSession } from '../http/require-session';
import { ElectionSummarySchema, errorResponses, json } from '../http/schemas';

const session = { tags: ['Mock elections'], security: [{ session: [] }], middleware: [requireSession] };
const ElectionParams = z.object({ election: z.string().min(1) });
const StageSchema = z.enum(MOCK_STAGES).openapi('MockStage');
const errors = {
  401: errorResponses[401],
  403: errorResponses[403],
  404: errorResponses[404],
  422: errorResponses[422],
};
const body = <T extends z.ZodTypeAny>(schema: T) => ({
  required: true,
  content: { 'application/json': { schema } },
});

const create = createRoute({
  method: 'post',
  path: '/workspaces/{workspace}/mock-elections',
  summary: 'Create a mock election with simulated voters',
  description: 'The creator joins the voter list and becomes an umpire. Mock voters never enter the registry.',
  ...session,
  request: {
    params: z.object({ workspace: z.string().min(1).openapi({ description: 'Workspace id or slug.' }) }),
    body: body(
      z
        .object({
          title: z.string().min(1).max(200),
          stage: StageSchema.default('open'),
          voters: z.number().int().min(1).max(CreateMockElection.MAX_VOTERS).default(50),
          tester_emails: z.array(z.string().max(320)).max(CreateMockElection.MAX_TESTERS).default([]),
          copy_from: z
            .string()
            .nullable()
            .default(null)
            .openapi({ description: 'Election whose offices and candidates to copy.' }),
        })
        .openapi('NewMockElection'),
    ),
  },
  responses: {
    201: json(z.object({ election: ElectionSummarySchema }).openapi('MockElectionCreated'), 'The mock election.'),
    ...errors,
  },
});

const progress = createRoute({
  method: 'get',
  path: '/elections/{election}/mock',
  summary: 'How many simulated voters have not voted yet',
  ...session,
  request: { params: ElectionParams },
  responses: {
    200: json(z.object({ remaining: z.number().int() }).openapi('MockProgress'), 'The simulation so far.'),
    ...errors,
  },
});

const moveStage = createRoute({
  method: 'post',
  path: '/elections/{election}/mock/stage',
  summary: 'Move a mock election forward to a stage',
  ...session,
  request: { params: ElectionParams, body: body(z.object({ stage: StageSchema })) },
  responses: { 204: { description: 'Moved.' }, 409: errorResponses[409], ...errors },
});

const castBallots = createRoute({
  method: 'post',
  path: '/elections/{election}/mock/ballots',
  summary: 'Cast random ballots for simulated voters',
  ...session,
  request: {
    params: ElectionParams,
    body: body(z.object({ count: z.number().int().min(1).max(RunMockElection.MAX_BALLOTS) })),
  },
  responses: {
    200: json(
      z.object({ cast: z.number().int(), remaining: z.number().int() }).openapi('SimulatedVotes'),
      'What was cast.',
    ),
    ...errors,
  },
});

const remove = createRoute({
  method: 'delete',
  path: '/elections/{election}/mock',
  summary: 'Delete a mock election and everything in it',
  ...session,
  request: { params: ElectionParams },
  responses: { 204: { description: 'Deleted.' }, ...errors },
});

export function registerMockElectionRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(create, async (c) => {
    const input = c.req.valid('json');
    const election = await c.var.services.createMockElection.execute(c.var.auth.user, c.req.valid('param').workspace, {
      title: input.title,
      stage: input.stage,
      voters: input.voters,
      testerEmails: input.tester_emails,
      copyFrom: input.copy_from,
    });

    return c.json({ election: Present.election(election) }, 201);
  });

  app.openapi(progress, async (c) => {
    const remaining = await c.var.services.voting.runMockElection.remaining(
      c.var.auth.user,
      c.req.valid('param').election,
    );

    return c.json({ remaining }, 200);
  });

  app.openapi(moveStage, async (c) => {
    await c.var.services.voting.runMockElection.moveTo(
      c.var.auth.user,
      c.req.valid('param').election,
      c.req.valid('json').stage,
    );

    return c.body(null, 204);
  });

  app.openapi(castBallots, async (c) => {
    const votes = await c.var.services.voting.runMockElection.castBallots(
      c.var.auth.user,
      c.req.valid('param').election,
      c.req.valid('json').count,
    );

    return c.json(votes, 200);
  });

  app.openapi(remove, async (c) => {
    await c.var.services.voting.runMockElection.remove(c.var.auth.user, c.req.valid('param').election);

    return c.body(null, 204);
  });
}
