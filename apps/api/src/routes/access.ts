import { Pagination } from '@ballot/app';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { Present } from '../http/presenters';
import { requireSession } from '../http/require-session';
import { errorResponses, json, PageQuerySchema, pageOf } from '../http/schemas';
import {
  AccessCatalogSchema,
  CustomRoleChangesSchema,
  CustomRoleInputSchema,
  CustomRoleSchema,
  presentAssignment,
  presentCustomRole,
  RoleAssignmentSchema,
  SystemRoleGrantRequestSchema,
} from './workspaces-shapes';

const session = { security: [{ session: [] }], middleware: [requireSession] };
const WorkspaceParams = z.object({ workspace: z.string().min(1).openapi({ description: 'Workspace id or slug.' }) });
const CustomRoleParams = z.object({ role: z.string().min(1) });
const CustomRolePage = pageOf(CustomRoleSchema, 'CustomRolePage');
const body = <T extends z.ZodTypeAny>(schema: T) => ({
  required: true as const,
  content: { 'application/json': { schema } },
});
const saveErrors = {
  401: errorResponses[401],
  403: errorResponses[403],
  404: errorResponses[404],
  409: errorResponses[409],
  422: errorResponses[422],
};

const catalog = createRoute({
  method: 'get',
  path: '/reference/access',
  tags: ['Roles'],
  summary: 'Every permission, and what each built-in role includes',
  ...session,
  responses: { 200: json(AccessCatalogSchema, 'The catalog.'), 401: errorResponses[401] },
});

const listSystemRoles = createRoute({
  method: 'get',
  path: '/system/roles',
  tags: ['Roles'],
  summary: 'Who holds system-wide access',
  ...session,
  request: { query: PageQuerySchema },
  responses: {
    200: json(pageOf(RoleAssignmentSchema, 'RoleAssignmentPage'), 'A page of role assignments.'),
    401: errorResponses[401],
    403: errorResponses[403],
  },
});

const grantSystemRole = createRoute({
  method: 'post',
  path: '/system/roles',
  tags: ['Roles'],
  summary: 'Give a system role or a system-wide permission by email',
  ...session,
  request: { body: body(SystemRoleGrantRequestSchema) },
  responses: {
    201: json(z.object({ id: z.string() }).openapi('RoleGranted'), 'Role assigned.'),
    ...saveErrors,
  },
});

const listSharedRoles = createRoute({
  method: 'get',
  path: '/system/custom-roles',
  tags: ['Roles'],
  summary: 'System roles and custom roles shared with every workspace',
  ...session,
  request: { query: PageQuerySchema },
  responses: {
    200: json(CustomRolePage, 'A page of custom roles.'),
    401: errorResponses[401],
    403: errorResponses[403],
  },
});

const createSharedRole = createRoute({
  method: 'post',
  path: '/system/custom-roles',
  tags: ['Roles'],
  summary: 'Create a system role, or one shared with every workspace',
  ...session,
  request: { body: body(CustomRoleInputSchema) },
  responses: { 201: json(CustomRoleSchema, 'The role.'), ...saveErrors },
});

const listWorkspaceCustomRoles = createRoute({
  method: 'get',
  path: '/workspaces/{workspace}/custom-roles',
  tags: ['Roles'],
  summary: 'Custom roles a workspace can assign, its own and shared',
  ...session,
  request: { params: WorkspaceParams, query: PageQuerySchema },
  responses: {
    200: json(CustomRolePage, 'A page of custom roles.'),
    401: errorResponses[401],
    404: errorResponses[404],
  },
});

const createWorkspaceRole = createRoute({
  method: 'post',
  path: '/workspaces/{workspace}/custom-roles',
  tags: ['Roles'],
  summary: 'Create a custom role in a workspace',
  ...session,
  request: { params: WorkspaceParams, body: body(CustomRoleInputSchema) },
  responses: { 201: json(CustomRoleSchema, 'The role.'), ...saveErrors },
});

const updateCustomRole = createRoute({
  method: 'put',
  path: '/custom-roles/{role}',
  tags: ['Roles'],
  summary: 'Change a custom role’s name and permissions',
  description: 'The change applies to everyone who holds the role. Its level cannot change.',
  ...session,
  request: { params: CustomRoleParams, body: body(CustomRoleChangesSchema) },
  responses: { 200: json(CustomRoleSchema, 'The role.'), ...saveErrors },
});

const deleteCustomRole = createRoute({
  method: 'delete',
  path: '/custom-roles/{role}',
  tags: ['Roles'],
  summary: 'Delete a custom role nobody holds',
  ...session,
  request: { params: CustomRoleParams },
  responses: {
    204: { description: 'Deleted.' },
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    409: errorResponses[409],
  },
});

/** System-wide access and custom roles at every level. */
export function registerAccessRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(catalog, (c) => c.json(c.var.services.accessCatalog(), 200));

  app.openapi(listSystemRoles, async (c) => {
    const { limit, cursor } = c.req.valid('query');
    const page = await c.var.services.listRoleAssignments.forSystem(c.var.auth.user, Pagination.request(limit, cursor));

    return c.json(Present.page(page, presentAssignment), 200);
  });

  app.openapi(grantSystemRole, async (c) => {
    const input = c.req.valid('json');
    const assignment = await c.var.services.grantRole.onSystem(c.var.auth.user, {
      email: input.email,
      name: input.name,
      role: input.role,
      customRoleId: input.custom_role_id,
      permission: input.permission,
    });

    return c.json({ id: assignment.id }, 201);
  });

  app.openapi(listSharedRoles, async (c) => {
    const { limit, cursor } = c.req.valid('query');
    const page = await c.var.services.customRoles.listShared(c.var.auth.user, Pagination.request(limit, cursor));

    return c.json(Present.page(page, presentCustomRole), 200);
  });

  app.openapi(createSharedRole, async (c) => {
    const { scope_type, ...input } = c.req.valid('json');
    const role = await c.var.services.customRoles.create(c.var.auth.user, null, { ...input, scopeType: scope_type });

    return c.json(presentCustomRole(role), 201);
  });

  app.openapi(listWorkspaceCustomRoles, async (c) => {
    const { limit, cursor } = c.req.valid('query');
    const page = await c.var.services.customRoles.listForWorkspace(
      c.var.auth.user,
      c.req.valid('param').workspace,
      Pagination.request(limit, cursor),
    );

    return c.json(Present.page(page, presentCustomRole), 200);
  });

  app.openapi(createWorkspaceRole, async (c) => {
    const { scope_type, ...input } = c.req.valid('json');
    const role = await c.var.services.customRoles.create(c.var.auth.user, c.req.valid('param').workspace, {
      ...input,
      scopeType: scope_type,
    });

    return c.json(presentCustomRole(role), 201);
  });

  app.openapi(updateCustomRole, async (c) => {
    const role = await c.var.services.customRoles.update(
      c.var.auth.user,
      c.req.valid('param').role,
      c.req.valid('json'),
    );

    return c.json(presentCustomRole(role), 200);
  });

  app.openapi(deleteCustomRole, async (c) => {
    await c.var.services.customRoles.remove(c.var.auth.user, c.req.valid('param').role);

    return c.body(null, 204);
  });
}
