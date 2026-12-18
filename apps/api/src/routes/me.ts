import { Pagination } from '@ballot/app';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { Present } from '../http/presenters';
import { requireSession } from '../http/require-session';
import {
  errorResponses,
  json,
  PageQuerySchema,
  PermissionSchema,
  pageOf,
  RoleGrantSchema,
  UserSchema,
} from '../http/schemas';

const me = createRoute({
  method: 'get',
  path: '/me',
  tags: ['Me'],
  summary: 'The signed-in user',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  responses: {
    200: json(
      z
        .object({
          user: UserSchema,
          permissions: z.array(PermissionSchema).openapi({ description: 'What the user may do system-wide.' }),
        })
        .openapi('Me'),
      'The signed-in user.',
    ),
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
  app.openapi(me, async (c) => {
    const permissions = await c.var.services.listSystemPermissions.execute(c.var.auth.user);

    return c.json({ user: Present.user(c.var.auth.user), permissions }, 200);
  });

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
