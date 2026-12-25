import type { AssignedAccess, AuditEvent, Election, Page, RoleGrant, User, Workspace } from '@ballot/app';

const assignedAccess = (access: AssignedAccess) => ({
  role: access.role,
  custom_role: access.customRole,
  permission: access.permission,
});

/** Turns domain entities into the snake_case shapes the OpenAPI contract publishes. */
export const Present = {
  assignedAccess,

  user: (user: User) => ({ id: user.id, email: user.email, name: user.name, sample: user.sample }),

  workspace: (workspace: Workspace) => ({
    id: workspace.id,
    slug: workspace.slug,
    name: workspace.name,
    country: workspace.country,
    phone_region: workspace.phoneRegion,
    sample: workspace.sample,
    created_at: workspace.createdAt,
  }),

  election: (election: Election) => ({
    id: election.id,
    workspace_id: election.workspaceId,
    slug: election.slug,
    title: election.title,
    status: election.status,
    opens_at: election.opensAt,
    closes_at: election.closesAt,
    sample: election.sample,
    mock: election.mock,
    created_at: election.createdAt,
  }),

  roleGrant: (grant: RoleGrant) => ({
    id: grant.id,
    ...assignedAccess(grant),
    scope_type: grant.scopeType,
    scope_id: grant.scopeId,
    scope_name: grant.scopeName,
    workspace_id: grant.workspaceId,
  }),

  auditEvent: (event: AuditEvent) => ({
    seq: event.seq,
    id: event.id,
    actor_id: event.actorId,
    actor_name: event.actorName,
    action: event.action,
    target_type: event.targetType,
    target_id: event.targetId,
    payload: event.payload,
    occurred_at: event.occurredAt,
    prev_hash: event.prevHash,
    hash: event.hash,
  }),

  page: <T, R>(page: Page<T>, item: (value: T) => R) => ({
    items: page.items.map(item),
    next_cursor: page.nextCursor,
  }),
};
