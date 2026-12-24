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
  {
    label: 'Roles',
    segment: 'roles',
    icon: 'roles',
    anyOf: ['assign_workspace_roles', 'assign_workspace_owner', 'manage_workspace_roles'],
  },
  { label: 'Audit log', segment: 'audit', icon: 'audit', anyOf: ['view_workspace_audit'] },
  { label: 'Settings', segment: 'settings', icon: 'settings', anyOf: ['manage_workspace', 'read_workspace_settings'] },
];

/** System sections, for people whose access is not tied to a workspace. */
export const SYSTEM_NAV: NavItem[] = [
  { label: 'People', segment: '', icon: 'roles', anyOf: ['assign_system_roles'] },
  {
    label: 'Roles and permissions',
    segment: 'roles',
    icon: 'settings',
    anyOf: ['assign_system_roles', 'manage_system_roles'],
  },
];

export const visibleNav = (permissions: Permission[], items = NAV_ITEMS) =>
  items.filter((item) => item.anyOf.some((permission) => permissions.includes(permission)));
