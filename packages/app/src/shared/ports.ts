import type {
  AccessCatalog,
  Decision,
  GrantRequest,
  Permission,
  Role,
  RoleAssignment,
  RoleDefinition,
  Scope,
} from '../access/rbac';
import type {
  AssignedRole,
  AuditEventInput,
  CustomRole,
  Election,
  ElectionStatus,
  RoleAssignmentRecord,
  RoleGrant,
  Session,
  SignInLink,
  User,
  Workspace,
} from './entities';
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
  create(user: User): Promise<void>;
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
  findById(id: string): Promise<RoleAssignmentRecord | null>;
  /** Returns false when the user already holds the role at that scope. */
  create(assignment: RoleAssignmentRecord): Promise<boolean>;
  delete(id: string): Promise<void>;
  /** Roles held on the workspace and its elections, or on one election when `electionId` is given. */
  listInWorkspace(workspaceId: string, page: PageRequest, electionId?: string): Promise<Page<AssignedRole>>;
  listOnSystem(page: PageRequest): Promise<Page<AssignedRole>>;
  /** Holders of a built-in role on one workspace or election, or system-wide when `scopeId` is null. */
  countAt(role: Role, scopeId: string | null): Promise<number>;
  /** People given `permission` directly on the election: on its own, by a custom role or by one of `roles`. */
  countHoldersOn(electionId: string, permission: Permission, roles: Role[]): Promise<number>;
  /** True when a user with this email holds any role on the election. */
  electionRoleHeldByEmail(electionId: string, email: string): Promise<boolean>;
}

export interface CustomRoleRepository {
  findById(id: string): Promise<CustomRole | null>;
  /** Roles a workspace can assign: its own and the shared ones for workspaces and elections. */
  listForWorkspace(workspaceId: string, page: PageRequest): Promise<Page<CustomRole>>;
  listShared(page: PageRequest): Promise<Page<CustomRole>>;
  /** Returns false when the name is taken in the same workspace, or among shared roles. */
  create(role: CustomRole): Promise<boolean>;
  /** Saves the name, description and permissions. Returns false when the name is taken. */
  update(role: CustomRole): Promise<boolean>;
  /** Returns false when someone still holds the role. */
  deleteUnassigned(id: string): Promise<boolean>;
}

export interface WorkspaceRepository {
  findById(id: string): Promise<Workspace | null>;
  findBySlug(slug: string): Promise<Workspace | null>;
  list(page: PageRequest): Promise<Page<Workspace>>;
  /** Workspaces where the user holds any role, at workspace or election scope. */
  listForMember(userId: string, page: PageRequest): Promise<Page<Workspace>>;
  create(workspace: Workspace): Promise<void>;
  /** Saves the name, country and phone region; other columns are left alone. */
  updateProfile(workspace: Workspace): Promise<void>;
}

export interface ElectionRepository {
  findById(id: string): Promise<Election | null>;
  findIdBySlug(slug: string): Promise<string | null>;
  listForWorkspace(workspaceId: string, page: PageRequest): Promise<Page<Election>>;
  /** Elections in the workspace where the user holds an election-scoped role. */
  listForMember(userId: string, workspaceId: string, page: PageRequest): Promise<Page<Election>>;
  create(election: Election): Promise<void>;
  /** Saves the title and schedule; status moves belong to their own use cases. */
  updateDetails(election: Election): Promise<void>;
  /** Saves the election's status and opening time if it is still at `from`. False when it has moved. */
  moveStage(election: Election, from: ElectionStatus): Promise<boolean>;
  /** Elections past draft whose voting should have opened by `now` and not closed yet, after `cursor` in id order. */
  dueForOpening(now: string, cursor: string | null, limit: number): Promise<string[]>;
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
  decideDefinition(actor: RoleAssignment[], definition: RoleDefinition): Decision;
  catalog(): AccessCatalog;
}

export interface AppConfig {
  appUrl: string;
  sessionTtlHours: number;
  signInLinkTtlMinutes: number;
  signInLinksPerHour: number;
}

export interface StoredFile {
  body: ReadableStream;
  contentType: string;
}

export interface UploadedFile {
  body: ArrayBuffer;
  contentType: string;
}

/** Object storage for uploads such as import files and photos. */
export interface FileStore {
  put(key: string, file: UploadedFile): Promise<void>;
  get(key: string): Promise<StoredFile | null>;
  delete(key: string): Promise<void>;
}
