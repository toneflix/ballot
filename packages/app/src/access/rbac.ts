/** TypeScript view of the domain crate's RBAC types. Names match the crate's serde output. */

export const ROLES = [
  'super_admin',
  'support',
  'owner',
  'admin',
  'registrar',
  'election_manager',
  'umpire',
  'accreditation_officer',
  'observer',
] as const;

export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'create_workspace',
  'view_system_health',
  'view_system_audit',
  'assign_super_admin',
  'assign_system_roles',
  'manage_system_roles',
  'reset_data',
  'view_workspace_profile',
  'view_workspace',
  'read_workspace_settings',
  'manage_workspace',
  'view_workspace_audit',
  'assign_workspace_owner',
  'assign_workspace_roles',
  'manage_workspace_roles',
  'create_election',
  'manage_registry',
  'run_imports',
  'read_import_status',
  'view_election',
  'assign_election_roles',
  'edit_ballot',
  'run_nominations',
  'set_accreditation_policy',
  'open_close_election',
  'view_accreditation',
  'view_participation',
  'review_ids',
  'approve_list_amendments',
  'sign_result',
  'watch_tallies',
  'view_election_audit',
  'view_voter_list',
  'edit_voter_list',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export type ScopeType = 'system' | 'workspace' | 'election';

export type Scope =
  | { type: 'system' }
  | { type: 'workspace'; workspace_id: string }
  | { type: 'election'; workspace_id: string; election_id: string };

/** What a custom role gives its holder: a set of permissions held at one scope type. */
export interface CustomRoleRules {
  scope_type: ScopeType;
  permissions: Permission[];
}

/** What an assignment gives: a built-in role, a custom role or a single permission. */
export type Access = { role: Role } | { custom_role: CustomRoleRules } | { permission: Permission };

export type RoleAssignment = Access & {
  scope_type: ScopeType;
  scope_id: string | null;
  workspace_id: string | null;
};

export type DenyReason = 'scope_mismatch' | 'missing_permission' | 'candidate_conflict' | 'exceeds_own_access';

export type Decision = { outcome: 'allow' } | { outcome: 'deny'; reason: DenyReason };

export type GrantRequest = Access & {
  target: Scope;
  grantee_is_candidate: boolean;
};

/** A custom role to be saved. `owner` is its workspace, or the system for a shared role. */
export interface RoleDefinition {
  owner: Scope;
  role: CustomRoleRules;
}

/** Every permission and built-in role, as the domain defines them. */
export interface AccessCatalog {
  permissions: Array<{ permission: Permission; scope_type: ScopeType; direct_only: boolean }>;
  roles: Array<{ role: Role; scope_type: ScopeType; permissions: Permission[] }>;
}

/** Builds scopes from loaded entities, so an election scope always carries its own workspace. */
export const Scopes = {
  system: (): Scope => ({ type: 'system' }),
  workspace: (workspaceId: string): Scope => ({ type: 'workspace', workspace_id: workspaceId }),
  forElection: (election: { id: string; workspaceId: string }): Scope => ({
    type: 'election',
    workspace_id: election.workspaceId,
    election_id: election.id,
  }),
};
