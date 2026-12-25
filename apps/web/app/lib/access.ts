import type { Schemas } from '@ballot/api-client';
import { roleLabel } from './format';

export type Permission = Schemas['Permission'];
export type ScopeType = Schemas['ScopeType'];

type AssignedAccess = Pick<Schemas['RoleGrant'], 'role' | 'custom_role' | 'permission'>;

const PERMISSION_LABELS: Record<Permission, string> = {
  create_workspace: 'Create workspaces',
  view_system_health: 'See if everything is running',
  view_system_audit: 'See the activity log for everything',
  assign_super_admin: 'Add and remove super admins',
  assign_system_roles: 'Decide who helps run everything',
  manage_system_roles: 'Make and edit shared roles',
  reset_data: 'Clear data and start over',
  view_workspace_profile: 'See the workspace name',
  view_workspace: 'See the workspace and its people',
  read_workspace_settings: 'See settings',
  manage_workspace: 'Change settings and branding',
  view_workspace_audit: 'See the audit log',
  assign_workspace_owner: 'Add and remove owners',
  assign_workspace_roles: 'Decide who can do what in the workspace',
  manage_workspace_roles: 'Make and edit custom roles',
  create_election: 'Create elections',
  manage_registry: 'Manage the voter registry',
  run_imports: 'Import members',
  read_import_status: 'See imports',
  view_election: 'See the election',
  assign_election_roles: 'Decide who can do what in the election',
  edit_ballot: 'Edit offices, candidates and dates',
  run_nominations: 'Run nominations',
  set_accreditation_policy: 'Choose how voters check in',
  open_close_election: 'Open and close voting',
  view_accreditation: 'See who has checked in',
  view_participation: 'See who has voted',
  review_ids: 'Check voter IDs',
  approve_list_amendments: 'Approve voter list changes',
  sign_result: 'Sign the result',
  watch_tallies: 'Watch the count while voting is open',
  view_election_audit: 'See the election’s audit log',
  view_voter_list: 'See the voter list',
  edit_voter_list: 'Edit the voter list',
};

export const permissionLabel = (permission: Permission) => PERMISSION_LABELS[permission] ?? permission;

export const LEVEL_LABELS: Record<ScopeType, string> = {
  system: 'Everything',
  workspace: 'Workspace',
  election: 'Election',
};

const DEPTH: Record<ScopeType, number> = { system: 0, workspace: 1, election: 2 };

/** The name shown for whatever an assignment gives. */
export function accessLabel({ role, custom_role, permission }: AssignedAccess): string {
  if (custom_role) {
    return custom_role.name;
  }

  return permission ? permissionLabel(permission) : roleLabel(role ?? '');
}

/** The permission needed to give or remove an assignment. */
export function assignerPermission(assignment: AssignedAccess & { scope_type: ScopeType }): Permission {
  if (assignment.role === 'super_admin') {
    return 'assign_super_admin';
  }
  if (assignment.role === 'owner') {
    return 'assign_workspace_owner';
  }

  return (
    { system: 'assign_system_roles', workspace: 'assign_workspace_roles', election: 'assign_election_roles' } as const
  )[assignment.scope_type];
}

export interface PermissionGroup {
  level: ScopeType;
  permissions: Permission[];
}

/** Permissions a role or grant at `level` can carry, grouped by what they act on. */
export function permissionsFor(catalog: Schemas['AccessCatalog'], level: ScopeType): PermissionGroup[] {
  const usable = catalog.permissions.filter(
    (entry) =>
      entry.permission !== 'view_workspace_profile' &&
      (entry.direct_only ? entry.scope_type === level : DEPTH[entry.scope_type] >= DEPTH[level]),
  );

  return (Object.keys(DEPTH) as ScopeType[])
    .map((scope) => ({
      level: scope,
      permissions: usable.filter((entry) => entry.scope_type === scope).map((entry) => entry.permission),
    }))
    .filter((group) => group.permissions.length > 0);
}
