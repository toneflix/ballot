import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { requireSession } from '../http/require-session';
import { errorResponses, json } from '../http/schemas';

const session = { tags: ['Resets'], security: [{ session: [] }], middleware: [requireSession] };

const confirmation = (what: string) => ({
  required: true,
  content: {
    'application/json': {
      schema: z.object({ confirmation: z.string().min(1).max(200).openapi({ description: what }) }),
    },
  },
});

const resetResponses = {
  204: { description: 'Reset.' },
  401: errorResponses[401],
  403: errorResponses[403],
  422: errorResponses[422],
};

const availability = createRoute({
  method: 'get',
  path: '/system/resets',
  summary: 'Whether resets are turned on, and whether the user may run them',
  ...session,
  responses: {
    200: json(
      z.object({ enabled: z.boolean(), allowed: z.boolean() }).openapi('ResetAvailability'),
      'Reset availability.',
    ),
    401: errorResponses[401],
  },
});

const resetSystem = createRoute({
  method: 'post',
  path: '/system/reset',
  summary: 'Delete all data except users with a system role (super admins)',
  ...session,
  request: { body: confirmation('The words “reset everything”.') },
  responses: resetResponses,
});

const resetWorkspace = createRoute({
  method: 'post',
  path: '/workspaces/{workspace}/reset',
  summary: 'Delete a workspace’s elections, registry and imports (super admins)',
  ...session,
  request: {
    params: z.object({ workspace: z.string().min(1).openapi({ description: 'Workspace id or slug.' }) }),
    body: confirmation('The workspace’s name.'),
  },
  responses: { ...resetResponses, 404: errorResponses[404] },
});

const resetElection = createRoute({
  method: 'post',
  path: '/elections/{election}/reset',
  summary: 'Return an election to draft without its votes, accreditations and nominations (super admins)',
  ...session,
  request: {
    params: z.object({ election: z.string().min(1) }),
    body: confirmation('The election’s title.'),
  },
  responses: { ...resetResponses, 404: errorResponses[404] },
});

export function registerResetRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(availability, async (c) => c.json(await c.var.services.resetData.availability(c.var.auth.user), 200));

  app.openapi(resetSystem, async (c) => {
    await c.var.services.resetData.system(c.var.auth.user, c.req.valid('json').confirmation);

    return c.body(null, 204);
  });

  app.openapi(resetWorkspace, async (c) => {
    await c.var.services.resetData.workspace(
      c.var.auth.user,
      c.req.valid('param').workspace,
      c.req.valid('json').confirmation,
    );

    return c.body(null, 204);
  });

  app.openapi(resetElection, async (c) => {
    await c.var.services.resetData.election(
      c.var.auth.user,
      c.req.valid('param').election,
      c.req.valid('json').confirmation,
    );

    return c.body(null, 204);
  });
}
