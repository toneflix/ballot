import type { AssignedRole, CustomRole } from '@ballot/app';
import { ROLES } from '@ballot/app';
import { z } from '@hono/zod-openapi';
import { Present } from '../http/presenters';
import { ASSIGNED_ACCESS, PermissionSchema, RoleSchema, ScopeTypeSchema } from '../http/schemas';

export const RoleAssignmentSchema = z
  .object({
    id: z.string(),
    ...ASSIGNED_ACCESS,
    scope_type: ScopeTypeSchema,
    scope_id: z.string().nullable(),
    scope_name: z.string().nullable(),
    workspace_id: z.string().nullable(),
    user: z.object({ id: z.string(), name: z.string(), email: z.string() }),
    created_at: z.string(),
  })
  .openapi('RoleAssignment');

export const SystemRoleGrantRequestSchema = z
  .object({
    email: z.email().max(320),
    name: z.string().max(200).optional(),
    role: z.enum(ROLES).optional(),
    custom_role_id: z.string().optional(),
    permission: PermissionSchema.optional(),
  })
  .openapi('SystemRoleGrantRequest', { description: 'Give exactly one of role, custom_role_id and permission.' });

export const RoleGrantRequestSchema = SystemRoleGrantRequestSchema.extend({
  election_id: z.string().optional().openapi({
    description: 'The election to grant on. Without it, a single permission covers the whole workspace.',
  }),
}).openapi('RoleGrantRequest');

export const CustomRoleSchema = z
  .object({
    id: z.string(),
    workspace_id: z.string().nullable().openapi({ description: 'Null for roles shared with every workspace.' }),
    name: z.string(),
    description: z.string().nullable(),
    scope_type: ScopeTypeSchema,
    permissions: z.array(PermissionSchema),
    created_at: z.string(),
  })
  .openapi('CustomRole');

export const CustomRoleChangesSchema = z
  .object({
    name: z.string().min(1).max(120),
    description: z.string().max(400).nullable().optional(),
    permissions: z.array(PermissionSchema).min(1),
  })
  .openapi('CustomRoleChanges');

export const CustomRoleInputSchema = CustomRoleChangesSchema.extend({ scope_type: ScopeTypeSchema }).openapi(
  'CustomRoleInput',
);

export const AccessCatalogSchema = z
  .object({
    permissions: z.array(
      z.object({
        permission: PermissionSchema,
        scope_type: ScopeTypeSchema,
        direct_only: z.boolean().openapi({ description: 'Counts only when held on the election itself.' }),
      }),
    ),
    roles: z.array(z.object({ role: RoleSchema, scope_type: ScopeTypeSchema, permissions: z.array(PermissionSchema) })),
  })
  .openapi('AccessCatalog');

export const presentAssignment = (assignment: AssignedRole) => ({
  id: assignment.id,
  ...Present.assignedAccess(assignment),
  scope_type: assignment.scopeType,
  scope_id: assignment.scopeId,
  scope_name: assignment.scopeName,
  workspace_id: assignment.workspaceId,
  user: assignment.user,
  created_at: assignment.createdAt,
});

export const presentCustomRole = (role: CustomRole) => ({
  id: role.id,
  workspace_id: role.workspaceId,
  name: role.name,
  description: role.description,
  scope_type: role.scopeType,
  permissions: role.permissions,
  created_at: role.createdAt,
});
