import { Pagination } from '@ballot/app';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { requireSession } from '../http/require-session';
import { errorResponses, json, PageQuerySchema, pageOf } from '../http/schemas';
import { ElectionParams } from './elections-shapes';
import { RegistryPresent, VoterSchema } from './registry-shapes';

const session = { security: [{ session: [] }], middleware: [requireSession] };
const changeErrors = {
  401: errorResponses[401],
  403: errorResponses[403],
  404: errorResponses[404],
  422: errorResponses[422],
};

const listVoters = createRoute({
  method: 'get',
  path: '/elections/{election}/voters',
  tags: ['Voter list'],
  summary: 'The election’s voter list',
  ...session,
  request: {
    params: ElectionParams,
    query: PageQuerySchema.extend({ q: z.string().max(100).optional().openapi({ description: 'Search text.' }) }),
  },
  responses: { 200: json(pageOf(VoterSchema, 'VoterPage'), 'A page of voters.'), ...changeErrors },
});

const addVoters = createRoute({
  method: 'post',
  path: '/elections/{election}/voters',
  tags: ['Voter list'],
  summary: 'List registry members as voters',
  ...session,
  request: {
    params: ElectionParams,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({ member_ids: z.array(z.string()).min(1).max(100) }).openapi('VotersToAdd'),
        },
      },
    },
  },
  responses: { 200: json(z.object({ added: z.number().int() }).openapi('VotersAdded'), 'How many.'), ...changeErrors },
});

const addFromRegistry = createRoute({
  method: 'post',
  path: '/elections/{election}/voters/from-registry',
  tags: ['Voter list'],
  summary: 'List one batch of the whole registry',
  description: 'Lists up to 500 members after `cursor`. Repeat with `next_cursor` until it is null.',
  ...session,
  request: {
    params: ElectionParams,
    body: {
      required: false,
      content: {
        'application/json': { schema: z.object({ cursor: z.string().optional() }).openapi('RegistryBatch') },
      },
    },
  },
  responses: {
    200: json(
      z.object({ added: z.number().int(), next_cursor: z.string().nullable() }).openapi('RegistryBatchAdded'),
      'This batch.',
    ),
    ...changeErrors,
  },
});

const removeVoter = createRoute({
  method: 'delete',
  path: '/elections/{election}/voters/{entry}',
  tags: ['Voter list'],
  summary: 'Take a voter off the list',
  ...session,
  request: { params: ElectionParams.extend({ entry: z.string().min(1) }) },
  responses: { 204: { description: 'Removed.' }, ...changeErrors },
});

export function registerElectionVoterRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(listVoters, async (c) => {
    const { limit, cursor, q } = c.req.valid('query');
    const page = await c.var.services.voterList.list(
      c.var.auth.user,
      c.req.valid('param').election,
      Pagination.request(limit, cursor),
      q,
    );

    return c.json({ items: page.items.map(RegistryPresent.voter), next_cursor: page.nextCursor }, 200);
  });

  app.openapi(addVoters, async (c) => {
    const added = await c.var.services.voterList.add(
      c.var.auth.user,
      c.req.valid('param').election,
      c.req.valid('json').member_ids,
    );

    return c.json({ added }, 200);
  });

  app.openapi(addFromRegistry, async (c) => {
    const cursor = c.req.header('Content-Type')?.includes('json') ? c.req.valid('json')?.cursor : undefined;
    const batch = await c.var.services.voterList.addFromRegistry(
      c.var.auth.user,
      c.req.valid('param').election,
      cursor,
    );

    return c.json({ added: batch.added, next_cursor: batch.nextCursor }, 200);
  });

  app.openapi(removeVoter, async (c) => {
    const { election, entry } = c.req.valid('param');
    await c.var.services.voterList.remove(c.var.auth.user, election, entry);

    return c.body(null, 204);
  });
}
