import { Pagination } from '@ballot/app';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { Present } from '../http/presenters';
import { requireSession } from '../http/require-session';
import {
  ElectionSummarySchema,
  errorResponses,
  json,
  PageQuerySchema,
  PermissionSchema,
  pageOf,
  WorkspaceSchema,
} from '../http/schemas';

const WorkspaceParams = z.object({
  workspace: z.string().min(1).openapi({ description: 'Workspace id or slug.', example: 'ochs2010-alumni' }),
});

const WorkspaceProfileSchema = z
  .object({
    name: z.string().min(1).max(200),
    country: z.string().length(2).openapi({ example: 'NG' }),
    phone_region: z.string().length(2).openapi({ example: 'NG' }),
  })
  .openapi('WorkspaceProfile');

const createWorkspace = createRoute({
  method: 'post',
  path: '/workspaces',
  tags: ['Workspaces'],
  summary: 'Create a workspace (system admins)',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: WorkspaceProfileSchema.extend({
            slug: z.string().min(3).max(48).openapi({ example: 'ochs2010-alumni' }),
          }).openapi('NewWorkspace'),
        },
      },
    },
  },
  responses: {
    201: json(z.object({ workspace: WorkspaceSchema }).openapi('WorkspaceCreated'), 'The new workspace.'),
    401: errorResponses[401],
    403: errorResponses[403],
    409: errorResponses[409],
    422: errorResponses[422],
  },
});

const updateWorkspace = createRoute({
  method: 'patch',
  path: '/workspaces/{workspace}',
  tags: ['Workspaces'],
  summary: 'Edit a workspace’s name, country and phone region',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: {
    params: WorkspaceParams,
    body: { required: true, content: { 'application/json': { schema: WorkspaceProfileSchema } } },
  },
  responses: {
    200: json(z.object({ workspace: WorkspaceSchema }).openapi('WorkspaceUpdated'), 'The workspace.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const phoneRegions = createRoute({
  method: 'get',
  path: '/reference/phone-regions',
  tags: ['Workspaces'],
  summary: 'Regions whose national phone numbers can be read',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  responses: {
    200: json(z.object({ regions: z.array(z.string()) }).openapi('PhoneRegions'), 'Region codes.'),
    401: errorResponses[401],
  },
});

const listWorkspaces = createRoute({
  method: 'get',
  path: '/workspaces',
  tags: ['Workspaces'],
  summary: 'Workspaces the signed-in user can see',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: { query: PageQuerySchema },
  responses: {
    200: json(pageOf(WorkspaceSchema, 'WorkspacePage'), 'A page of workspaces.'),
    401: errorResponses[401],
    422: errorResponses[422],
  },
});

const getWorkspace = createRoute({
  method: 'get',
  path: '/workspaces/{workspace}',
  tags: ['Workspaces'],
  summary: 'A workspace, with what the signed-in user may do in it',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: { params: WorkspaceParams },
  responses: {
    200: json(
      z.object({ workspace: WorkspaceSchema, permissions: z.array(PermissionSchema) }).openapi('WorkspaceView'),
      'The workspace.',
    ),
    401: errorResponses[401],
    404: errorResponses[404],
  },
});

const listElections = createRoute({
  method: 'get',
  path: '/workspaces/{workspace}/elections',
  tags: ['Workspaces'],
  summary: 'Elections in a workspace the signed-in user can see',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: { params: WorkspaceParams, query: PageQuerySchema },
  responses: {
    200: json(pageOf(ElectionSummarySchema, 'ElectionSummaryPage'), 'A page of elections.'),
    401: errorResponses[401],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

export function registerWorkspaceRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(phoneRegions, (c) => c.json({ regions: c.var.services.memberNormalizer.phoneRegions() }, 200));

  app.openapi(createWorkspace, async (c) => {
    const body = c.req.valid('json');
    const workspace = await c.var.services.createWorkspace.execute(c.var.auth.user, {
      slug: body.slug,
      name: body.name,
      country: body.country,
      phoneRegion: body.phone_region,
    });

    return c.json({ workspace: Present.workspace(workspace) }, 201);
  });

  app.openapi(updateWorkspace, async (c) => {
    const body = c.req.valid('json');
    const workspace = await c.var.services.updateWorkspace.execute(c.var.auth.user, c.req.valid('param').workspace, {
      name: body.name,
      country: body.country,
      phoneRegion: body.phone_region,
    });

    return c.json({ workspace: Present.workspace(workspace) }, 200);
  });

  app.openapi(listWorkspaces, async (c) => {
    const { limit, cursor } = c.req.valid('query');
    const page = await c.var.services.listWorkspaces.execute(c.var.auth.user, Pagination.request(limit, cursor));

    return c.json(Present.page(page, Present.workspace), 200);
  });

  app.openapi(getWorkspace, async (c) => {
    const view = await c.var.services.getWorkspace.execute(c.var.auth.user, c.req.valid('param').workspace);

    return c.json({ workspace: Present.workspace(view.workspace), permissions: view.permissions }, 200);
  });

  app.openapi(listElections, async (c) => {
    const { limit, cursor } = c.req.valid('query');
    const page = await c.var.services.listWorkspaceElections.execute(
      c.var.auth.user,
      c.req.valid('param').workspace,
      Pagination.request(limit, cursor),
    );

    return c.json(Present.page(page, Present.election), 200);
  });
}
