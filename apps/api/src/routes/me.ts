import { Pagination } from '@ballot/app';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { Present } from '../http/presenters';
import { requireSession } from '../http/require-session';
import { errorResponses, json, PageQuerySchema, pageOf, RoleGrantSchema, UserSchema } from '../http/schemas';

const me = createRoute({
  method: 'get',
  path: '/me',
  tags: ['Me'],
  summary: 'The signed-in user',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  responses: {
    200: json(z.object({ user: UserSchema }).openapi('Me'), 'The signed-in user.'),
    401: errorResponses[401],
  },
});

const myRoles = createRoute({
  method: 'get',
  path: '/me/roles',
  tags: ['Me'],
  summary: 'Roles the signed-in user holds, at every scope',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: {
    query: PageQuerySchema.extend({
      workspace: z.string().optional().openapi({ description: 'Only roles held in this workspace id.' }),
    }),
  },
  responses: {
    200: json(pageOf(RoleGrantSchema, 'RoleGrantPage'), 'A page of role grants.'),
    401: errorResponses[401],
    422: errorResponses[422],
  },
});

export function registerMeRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(me, (c) => c.json({ user: Present.user(c.var.auth.user) }, 200));

  app.openapi(myRoles, async (c) => {
    const { limit, cursor, workspace } = c.req.valid('query');
    const page = await c.var.services.listMyRoles.execute(
      c.var.auth.user,
      Pagination.request(limit, cursor),
      workspace,
    );

    return c.json(Present.page(page, Present.roleGrant), 200);
  });
}
