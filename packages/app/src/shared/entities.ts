import type { Role, ScopeType } from '../access/rbac';

export interface User {
  id: string;
  email: string;
  name: string;
  sample: boolean;
  createdAt: string;
}

export interface Session {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  createdAt: string;
}

export interface SignInLink {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

export interface Workspace {
  id: string;
  slug: string;
  name: string;
  country: string;
  phoneRegion: string;
  sample: boolean;
  createdAt: string;
}

export const ELECTION_STATUSES = ['draft', 'nomination', 'accreditation', 'open', 'closed', 'published'] as const;

export type ElectionStatus = (typeof ELECTION_STATUSES)[number];

export interface Election {
  id: string;
  workspaceId: string;
  title: string;
  status: ElectionStatus;
  opensAt: string | null;
  closesAt: string | null;
  sample: boolean;
  /** A rehearsal with simulated voters, labelled as such everywhere. */
  mock: boolean;
  createdAt: string;
}

/** A role assignment with the name of the workspace or election it is held on. */
export interface RoleGrant {
  id: string;
  role: Role;
  scopeType: ScopeType;
  scopeId: string | null;
  scopeName: string | null;
  workspaceId: string | null;
}

/** A stored role assignment. `workspaceId` is the workspace the scope sits in, null for system roles. */
export interface RoleAssignmentRecord {
  id: string;
  userId: string;
  role: Role;
  scopeType: ScopeType;
  scopeId: string | null;
  workspaceId: string | null;
  grantedBy: string | null;
  createdAt: string;
}

/** A role assignment with the person holding it and the name of its scope. */
export interface AssignedRole extends RoleAssignmentRecord {
  user: Pick<User, 'id' | 'name' | 'email'>;
  scopeName: string | null;
}

export interface AuditEventInput {
  actorId: string | null;
  workspaceId?: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  payload: Record<string, unknown>;
}
