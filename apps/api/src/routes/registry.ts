import { type MemberInput, Pagination } from '@ballot/app';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { requireSession } from '../http/require-session';
import { errorResponses, json, PageQuerySchema, pageOf } from '../http/schemas';
import { MemberInputSchema, MemberSchema, RegistryPresent, RegistrySummarySchema } from './registry-shapes';

const session = { security: [{ session: [] }], middleware: [requireSession] };
const WorkspaceParams = z.object({ workspace: z.string().min(1).openapi({ description: 'Workspace id or slug.' }) });
const MemberSaved = z.object({ member: MemberSchema }).openapi('MemberSaved');
const changeErrors = {
  401: errorResponses[401],
  403: errorResponses[403],
  404: errorResponses[404],
  409: errorResponses[409],
  422: errorResponses[422],
};

const listMembers = createRoute({
  method: 'get',
  path: '/workspaces/{workspace}/members',
  tags: ['Registry'],
  summary: 'Members in the workspace registry',
  ...session,
  request: {
    params: WorkspaceParams,
    query: PageQuerySchema.extend({ q: z.string().max(100).optional().openapi({ description: 'Search text.' }) }),
  },
  responses: { 200: json(pageOf(MemberSchema, 'MemberPage'), 'A page of members.'), ...changeErrors },
});

const summary = createRoute({
  method: 'get',
  path: '/workspaces/{workspace}/registry-summary',
  tags: ['Registry'],
  summary: 'How many members the registry holds, and how they can be reached',
  ...session,
  request: { params: WorkspaceParams },
  responses: { 200: json(RegistrySummarySchema, 'Counts.'), ...changeErrors },
});

const addMember = createRoute({
  method: 'post',
  path: '/workspaces/{workspace}/members',
  tags: ['Registry'],
  summary: 'Add one member by hand, with the same checks as an import',
  description:
    'Invalid fields answer 422 with `details.issues`; a shared email, phone or member number answers 409 with `details.member_id`.',
  ...session,
  request: {
    params: WorkspaceParams,
    body: { required: true, content: { 'application/json': { schema: MemberInputSchema } } },
  },
  responses: { 201: json(MemberSaved, 'The member.'), ...changeErrors },
});

const updateMember = createRoute({
  method: 'patch',
  path: '/members/{member}',
  tags: ['Registry'],
  summary: 'Edit a member',
  ...session,
  request: {
    params: z.object({ member: z.string().min(1) }),
    body: { required: true, content: { 'application/json': { schema: MemberInputSchema } } },
  },
  responses: { 200: json(MemberSaved, 'The member.'), ...changeErrors },
});

export function registerRegistryRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(listMembers, async (c) => {
    const { limit, cursor, q } = c.req.valid('query');
    const page = await c.var.services.memberRegistry.list(
      c.var.auth.user,
      c.req.valid('param').workspace,
      Pagination.request(limit, cursor),
      q,
    );

    return c.json({ items: page.items.map(RegistryPresent.member), next_cursor: page.nextCursor }, 200);
  });

  app.openapi(summary, async (c) => {
    const counts = await c.var.services.memberRegistry.summary(c.var.auth.user, c.req.valid('param').workspace);

    return c.json(RegistryPresent.summary(counts), 200);
  });

  app.openapi(addMember, async (c) => {
    const member = await c.var.services.memberRegistry.add(
      c.var.auth.user,
      c.req.valid('param').workspace,
      c.req.valid('json') as MemberInput,
    );

    return c.json({ member: RegistryPresent.member(member) }, 201);
  });

  app.openapi(updateMember, async (c) => {
    const member = await c.var.services.memberRegistry.update(
      c.var.auth.user,
      c.req.valid('param').member,
      c.req.valid('json') as MemberInput,
    );

    return c.json({ member: RegistryPresent.member(member) }, 200);
  });
}
