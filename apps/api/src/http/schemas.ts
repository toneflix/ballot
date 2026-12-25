import { ELECTION_STATUSES, Pagination, PERMISSIONS, ROLES } from '@ballot/app';
import { z } from '@hono/zod-openapi';

export const ErrorSchema = z
  .object({
    error: z.object({
      code: z.string().openapi({ example: 'forbidden' }),
      message: z.string(),
      details: z.record(z.string(), z.unknown()).optional(),
    }),
  })
  .openapi('Error');

export const PageQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(Pagination.MAX_LIMIT)
    .optional()
    .openapi({ example: Pagination.DEFAULT_LIMIT }),
  cursor: z.string().optional().openapi({ description: 'next_cursor from the previous page.' }),
});

export const pageOf = <T extends z.ZodTypeAny>(item: T, name: string) =>
  z
    .object({
      items: z.array(item),
      next_cursor: z.string().nullable(),
    })
    .openapi(name);

export const RoleSchema = z.enum(ROLES).openapi('Role');
export const PermissionSchema = z.enum(PERMISSIONS).openapi('Permission');
export const ScopeTypeSchema = z.enum(['system', 'workspace', 'election']).openapi('ScopeType');

/** The access an assignment gives. Exactly one of the three is set. */
export const ASSIGNED_ACCESS = {
  role: z.enum(ROLES).nullable().openapi({ description: 'A built-in role.' }),
  custom_role: z.object({ id: z.string(), name: z.string() }).nullable(),
  permission: z.enum(PERMISSIONS).nullable().openapi({ description: 'A permission granted on its own.' }),
};

export const UserSchema = z
  .object({
    id: z.string(),
    email: z.string(),
    name: z.string(),
    sample: z.boolean(),
  })
  .openapi('User');

export const RoleGrantSchema = z
  .object({
    id: z.string(),
    ...ASSIGNED_ACCESS,
    scope_type: ScopeTypeSchema,
    scope_id: z.string().nullable(),
    scope_name: z.string().nullable(),
    workspace_id: z.string().nullable(),
  })
  .openapi('RoleGrant');

export const WorkspaceSchema = z
  .object({
    id: z.string(),
    slug: z.string(),
    name: z.string(),
    country: z.string().openapi({ example: 'NG' }),
    phone_region: z.string().openapi({ example: 'NG' }),
    sample: z.boolean(),
    created_at: z.string(),
  })
  .openapi('Workspace');

export const ElectionSummarySchema = z
  .object({
    id: z.string(),
    workspace_id: z.string(),
    slug: z.string().openapi({ description: 'Names the election in public links, where its id works too.' }),
    title: z.string(),
    status: z.enum(ELECTION_STATUSES),
    opens_at: z.string().nullable(),
    closes_at: z.string().nullable(),
    sample: z.boolean(),
    mock: z.boolean(),
    created_at: z.string(),
  })
  .openapi('ElectionSummary');

export const AuditEventSchema = z
  .object({
    seq: z.number().int(),
    id: z.string(),
    actor_id: z.string().nullable(),
    actor_name: z.string().nullable(),
    action: z.string().openapi({ example: 'auth.session_started' }),
    target_type: z.string(),
    target_id: z.string().nullable(),
    payload: z.record(z.string(), z.unknown()),
    occurred_at: z.string(),
    prev_hash: z.string(),
    hash: z.string(),
  })
  .openapi('AuditEvent');

export const errorResponses = {
  401: { description: 'Not signed in.', content: { 'application/json': { schema: ErrorSchema } } },
  403: { description: 'Signed in without access.', content: { 'application/json': { schema: ErrorSchema } } },
  404: { description: 'Not found.', content: { 'application/json': { schema: ErrorSchema } } },
  409: { description: 'Clashes with existing data.', content: { 'application/json': { schema: ErrorSchema } } },
  422: { description: 'Invalid input.', content: { 'application/json': { schema: ErrorSchema } } },
} as const;

export const json = <T extends z.ZodTypeAny>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});
