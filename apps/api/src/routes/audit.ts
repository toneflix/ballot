import { Pagination, VerifyAuditChain } from '@ballot/app';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { Present } from '../http/presenters';
import { requireSession } from '../http/require-session';
import { AuditEventSchema, errorResponses, json, pageOf } from '../http/schemas';

const WorkspaceParams = z.object({
  workspace: z.string().min(1).openapi({ description: 'Workspace id or slug.', example: 'ochs2010-alumni' }),
});

const listAudit = createRoute({
  method: 'get',
  path: '/workspaces/{workspace}/audit-events',
  tags: ['Audit'],
  summary: "A workspace's audit events, newest first",
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: {
    params: WorkspaceParams,
    query: z.object({
      limit: z.coerce.number().int().min(1).max(Pagination.MAX_LIMIT).optional(),
      cursor: z.string().regex(/^\d+$/).optional().openapi({ description: 'next_cursor from the previous page.' }),
      target: z.string().optional().openapi({ description: 'Only events about this target id, such as an election.' }),
    }),
  },
  responses: {
    200: json(pageOf(AuditEventSchema, 'AuditEventPage'), 'A page of audit events.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const verifyChain = createRoute({
  method: 'get',
  path: '/workspaces/{workspace}/audit-chain',
  tags: ['Audit'],
  summary: 'Checks one slice of the audit hash chain',
  description:
    'The chain spans the whole system. Walk it by passing next_after back as after until it is null; only sequence numbers and the outcome are returned.',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: {
    params: WorkspaceParams,
    query: z.object({
      after: z.coerce.number().int().min(0).default(0),
      limit: z.coerce.number().int().min(1).max(VerifyAuditChain.MAX_SLICE).default(VerifyAuditChain.MAX_SLICE),
    }),
  },
  responses: {
    200: json(
      z
        .object({
          checked: z.number().int(),
          broken_at: z.number().int().nullable(),
          next_after: z.number().int().nullable(),
        })
        .openapi('AuditChainCheck'),
      'The outcome for this slice.',
    ),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

export function registerAuditRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(listAudit, async (c) => {
    const { limit, cursor, target } = c.req.valid('query');
    const page = await c.var.services.listWorkspaceAudit.execute(
      c.var.auth.user,
      c.req.valid('param').workspace,
      Pagination.request(limit, cursor),
      target,
    );

    return c.json(Present.page(page, Present.auditEvent), 200);
  });

  app.openapi(verifyChain, async (c) => {
    const { after, limit } = c.req.valid('query');
    const check = await c.var.services.verifyAuditChain.execute(
      c.var.auth.user,
      c.req.valid('param').workspace,
      after,
      limit,
    );

    return c.json({ checked: check.checked, broken_at: check.brokenAtSeq, next_after: check.nextAfterSeq }, 200);
  });
}
