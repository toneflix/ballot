import type { Election, Page, RoleGrant, User, Workspace } from '@ballot/app';

/** Turns domain entities into the snake_case shapes the OpenAPI contract publishes. */
export const Present = {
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
    title: election.title,
    status: election.status,
    opens_at: election.opensAt,
    closes_at: election.closesAt,
    sample: election.sample,
    created_at: election.createdAt,
  }),

  roleGrant: (grant: RoleGrant) => ({
    id: grant.id,
    role: grant.role,
    scope_type: grant.scopeType,
    scope_id: grant.scopeId,
    scope_name: grant.scopeName,
    workspace_id: grant.workspaceId,
  }),

  page: <T, R>(page: Page<T>, item: (value: T) => R) => ({
    items: page.items.map(item),
    next_cursor: page.nextCursor,
  }),
};
