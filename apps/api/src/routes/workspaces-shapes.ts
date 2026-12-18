import type { AssignedRole } from '@ballot/app';
import { z } from '@hono/zod-openapi';
import { RoleSchema, ScopeTypeSchema } from '../http/schemas';

export const RoleAssignmentSchema = z
  .object({
    id: z.string(),
    role: RoleSchema,
    scope_type: ScopeTypeSchema,
    scope_id: z.string().nullable(),
    scope_name: z.string().nullable(),
    workspace_id: z.string().nullable(),
    user: z.object({ id: z.string(), name: z.string(), email: z.string() }),
    created_at: z.string(),
  })
  .openapi('RoleAssignment');

export const presentAssignment = (assignment: AssignedRole) => ({
  id: assignment.id,
  role: assignment.role,
  scope_type: assignment.scopeType,
  scope_id: assignment.scopeId,
  scope_name: assignment.scopeName,
  workspace_id: assignment.workspaceId,
  user: assignment.user,
  created_at: assignment.createdAt,
});
