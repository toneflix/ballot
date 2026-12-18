import { Pagination, ROLES } from '@ballot/app';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { requireSession } from '../http/require-session';
import { errorResponses, json, PageQuerySchema, pageOf } from '../http/schemas';
import { ElectionParams } from './elections-shapes';
import { presentAssignment, RoleAssignmentSchema } from './workspaces-shapes';

const session = { security: [{ session: [] }], middleware: [requireSession] };
const WorkspaceParams = z.object({ workspace: z.string().min(1).openapi({ description: 'Workspace id or slug.' }) });
const RoleAssignmentPage = pageOf(RoleAssignmentSchema, 'RoleAssignmentPage');

const listWorkspaceRoles = createRoute({
  method: 'get',
  path: '/workspaces/{workspace}/roles',
  tags: ['Roles'],
  summary: 'Roles held in a workspace and its elections',
  ...session,
  request: { params: WorkspaceParams, query: PageQuerySchema },
  responses: {
    200: json(RoleAssignmentPage, 'A page of role assignments.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
  },
});

const listElectionRoles = createRoute({
  method: 'get',
  path: '/elections/{election}/roles',
  tags: ['Roles'],
  summary: 'Roles held on one election',
  ...session,
  request: { params: ElectionParams, query: PageQuerySchema },
  responses: {
    200: json(RoleAssignmentPage, 'A page of role assignments.'),
    401: errorResponses[401],
    404: errorResponses[404],
  },
});

const grantRole = createRoute({
  method: 'post',
  path: '/workspaces/{workspace}/roles',
  tags: ['Roles'],
  summary: 'Assign a workspace or election role by email',
  description: 'Creates the person’s account when they have none; `name` is then required.',
  ...session,
  request: {
    params: WorkspaceParams,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z
            .object({
              email: z.email().max(320),
              name: z.string().max(200).optional(),
              role: z.enum(ROLES),
              election_id: z.string().optional(),
            })
            .openapi('RoleGrantRequest'),
        },
      },
    },
  },
  responses: {
    201: json(z.object({ id: z.string() }).openapi('RoleGranted'), 'Role assigned.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    409: errorResponses[409],
    422: errorResponses[422],
  },
});

const revokeRole = createRoute({
  method: 'delete',
  path: '/roles/{assignment}',
  tags: ['Roles'],
  summary: 'Remove a role assignment',
  ...session,
  request: { params: z.object({ assignment: z.string().min(1) }) },
  responses: {
    204: { description: 'Removed.' },
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

export function registerWorkspaceRoleRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(listWorkspaceRoles, async (c) => {
    const { limit, cursor } = c.req.valid('query');
    const page = await c.var.services.listRoleAssignments.forWorkspace(
      c.var.auth.user,
      c.req.valid('param').workspace,
      Pagination.request(limit, cursor),
    );

    return c.json({ items: page.items.map(presentAssignment), next_cursor: page.nextCursor }, 200);
  });

  app.openapi(listElectionRoles, async (c) => {
    const { limit, cursor } = c.req.valid('query');
    const page = await c.var.services.listRoleAssignments.forElection(
      c.var.auth.user,
      c.req.valid('param').election,
      Pagination.request(limit, cursor),
    );

    return c.json({ items: page.items.map(presentAssignment), next_cursor: page.nextCursor }, 200);
  });

  app.openapi(grantRole, async (c) => {
    const body = c.req.valid('json');
    const assignment = await c.var.services.grantRole.execute(c.var.auth.user, c.req.valid('param').workspace, {
      email: body.email,
      name: body.name,
      role: body.role,
      electionId: body.election_id,
    });

    return c.json({ id: assignment.id }, 201);
  });

  app.openapi(revokeRole, async (c) => {
    await c.var.services.revokeRole.execute(c.var.auth.user, c.req.valid('param').assignment);

    return c.body(null, 204);
  });
}
