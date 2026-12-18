import type { Schemas } from '@ballot/api-client';
import type { Icons } from '../ui/icons';

type Permission = Schemas['Permission'];

export interface NavItem {
  label: string;
  segment: string;
  icon: keyof typeof Icons;
  /** Shown when the user holds any of these in the workspace. */
  anyOf: Permission[];
}

/** Workspace sections, in sidebar order. Each is its own route module in app/routes/workspace. */
export const NAV_ITEMS: NavItem[] = [
  { label: 'Overview', segment: '', icon: 'overview', anyOf: ['view_workspace_profile'] },
  { label: 'Elections', segment: 'elections', icon: 'elections', anyOf: ['view_workspace_profile'] },
  { label: 'Voter registry', segment: 'registry', icon: 'registry', anyOf: ['manage_registry', 'read_import_status'] },
  { label: 'Roles', segment: 'roles', icon: 'roles', anyOf: ['assign_workspace_roles', 'assign_workspace_owner'] },
  { label: 'Audit log', segment: 'audit', icon: 'audit', anyOf: ['view_workspace_audit'] },
  { label: 'Settings', segment: 'settings', icon: 'settings', anyOf: ['manage_workspace', 'read_workspace_settings'] },
];

export const visibleNav = (permissions: Permission[]) =>
  NAV_ITEMS.filter((item) => item.anyOf.some((permission) => permissions.includes(permission)));
