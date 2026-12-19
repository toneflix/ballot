import type { Decision, GrantRequest, Permission, RoleAssignment, Scope } from '../access/rbac';
import type { AuditEventInput, Election, RoleGrant, Session, SignInLink, User, Workspace } from './entities';
import type { Page, PageRequest } from './pagination';

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(): string;
}

export interface UserRepository {
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
}

export interface SessionRepository {
  create(session: Session): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<Session | null>;
  delete(id: string): Promise<void>;
  /** Deletes up to `limit` sessions that expired before `before`. Returns how many went. */
  deleteExpired(before: string, limit: number): Promise<number>;
}

export interface SignInLinkRepository {
  create(link: SignInLink): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<SignInLink | null>;
  /** Marks the link used if it is still unused. Returns false when another request claimed it first. */
  claim(id: string, usedAt: string): Promise<boolean>;
  countCreatedSince(userId: string, since: string): Promise<number>;
  /** Deletes up to `limit` links that expired before `before`, used or not. Returns how many went. */
  deleteExpired(before: string, limit: number): Promise<number>;
}

export interface RoleAssignmentRepository {
  /** Assignments that bear on `scope`: those covering it, plus election roles inside a workspace target. */
  forUserAt(userId: string, scope: Scope): Promise<RoleAssignment[]>;
  /** The user's grants, optionally only those held on a workspace or its elections. */
  listForUser(userId: string, page: PageRequest, workspaceId?: string): Promise<Page<RoleGrant>>;
}

export interface WorkspaceRepository {
  findById(id: string): Promise<Workspace | null>;
  findBySlug(slug: string): Promise<Workspace | null>;
  list(page: PageRequest): Promise<Page<Workspace>>;
  /** Workspaces where the user holds any role, at workspace or election scope. */
  listForMember(userId: string, page: PageRequest): Promise<Page<Workspace>>;
}

export interface ElectionRepository {
  findById(id: string): Promise<Election | null>;
  listForWorkspace(workspaceId: string, page: PageRequest): Promise<Page<Election>>;
  /** Elections in the workspace where the user holds an election-scoped role. */
  listForMember(userId: string, workspaceId: string, page: PageRequest): Promise<Page<Election>>;
}

export interface AuditTrail {
  record(event: AuditEventInput): Promise<void>;
}

export interface SignInLinkMessage {
  to: string;
  name: string;
  url: string;
  expiresAt: string;
}

/** A one-time code for a voter, sent by email or SMS. */
export interface AccessCodeMessage {
  channel: 'email' | 'sms';
  to: string;
  name: string;
  code: string;
  electionTitle: string;
  workspaceName: string;
  expiresAt: string;
}

/** Tells a nominee they were nominated, with the link to accept or decline. */
export interface NominationNoticeMessage {
  channel: 'email' | 'sms';
  to: string;
  name: string;
  officeTitle: string;
  electionTitle: string;
  workspaceName: string;
  url: string;
}

export interface Notifier {
  sendSignInLink(message: SignInLinkMessage): Promise<void>;
  sendAccessCode(message: AccessCodeMessage): Promise<void>;
  sendNominationNotice(message: NominationNoticeMessage): Promise<void>;
}

/** The domain authorizer. Every permission question goes through it. */
export interface Authorizer {
  decide(assignments: RoleAssignment[], permission: Permission, target: Scope): Decision;
  decideAcross(assignments: RoleAssignment[], permission: Permission, within: Scope): Decision;
  permissionsAt(assignments: RoleAssignment[], target: Scope): Permission[];
  decideGrant(actor: RoleAssignment[], request: GrantRequest): Decision;
}

export interface AppConfig {
  appUrl: string;
  sessionTtlHours: number;
  signInLinkTtlMinutes: number;
  signInLinksPerHour: number;
}
