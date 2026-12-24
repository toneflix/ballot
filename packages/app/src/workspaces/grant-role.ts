import type { AccessControl } from '../access/access-control';
import type { AccessRules } from '../access/access-rules';
import { type Permission, type Role, type Scope, Scopes } from '../access/rbac';
import type { CandidateRepository } from '../elections/ports';
import type { AssignedAccess, CustomRole, RoleAssignmentRecord, User } from '../shared/entities';
import { ConflictError, ForbiddenError, InvalidInputError } from '../shared/errors';
import type {
  AuditTrail,
  Clock,
  CustomRoleRepository,
  ElectionRepository,
  IdGenerator,
  RoleAssignmentRepository,
  UserRepository,
} from '../shared/ports';
import type { GetWorkspace } from './get-workspace';

/** What to give: exactly one of a built-in role, a custom role or a single permission. */
export interface AccessInput {
  role?: Role | undefined;
  customRoleId?: string | undefined;
  permission?: Permission | undefined;
}

export interface GrantRoleInput extends AccessInput {
  email: string;
  /** Needed only when the person has no account yet. */
  name?: string | undefined;
}

/** Gives a person a role or a single permission by email, creating their account when they have none. */
export class GrantRole {
  constructor(
    private readonly getWorkspace: GetWorkspace,
    private readonly elections: ElectionRepository,
    private readonly candidates: CandidateRepository,
    private readonly users: UserRepository,
    private readonly assignments: RoleAssignmentRepository,
    private readonly customRoles: CustomRoleRepository,
    private readonly access: AccessControl,
    private readonly rules: AccessRules,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  /** Grants on a workspace, or on one of its elections when `electionId` is given. */
  async inWorkspace(
    actor: User,
    workspaceIdOrSlug: string,
    input: GrantRoleInput & { electionId?: string | undefined },
  ): Promise<RoleAssignmentRecord> {
    const { workspace } = await this.getWorkspace.execute(actor, workspaceIdOrSlug);
    const customRole = await this.customRole(input, workspace.id);
    const scope = await this.scopeFor(workspace.id, input, customRole);

    return this.grant(actor, scope, input, customRole);
  }

  async onSystem(actor: User, input: GrantRoleInput): Promise<RoleAssignmentRecord> {
    return this.grant(actor, Scopes.system(), input, await this.customRole(input, null));
  }

  private async grant(
    actor: User,
    scope: Scope,
    input: GrantRoleInput,
    customRole: CustomRole | null,
  ): Promise<RoleAssignmentRecord> {
    const email = input.email.trim().toLowerCase();
    const given: AssignedAccess = {
      role: input.role ?? null,
      customRole: customRole && { id: customRole.id, name: customRole.name },
      permission: input.permission ?? null,
    };

    await this.ensureMayGrant(actor, scope, given, email);

    const grantee = await this.findOrCreateUser(email, input.name);
    const assignment: RoleAssignmentRecord = {
      ...given,
      id: this.ids.next(),
      userId: grantee.id,
      scopeType: scope.type,
      scopeId: scope.type === 'election' ? scope.election_id : scope.type === 'workspace' ? scope.workspace_id : null,
      workspaceId: scope.type === 'system' ? null : scope.workspace_id,
      grantedBy: actor.id,
      createdAt: this.clock.now().toISOString(),
    };

    if (!(await this.assignments.create(assignment))) {
      throw new ConflictError(`${grantee.name} already has this access.`);
    }
    await this.audit.record({
      actorId: actor.id,
      workspaceId: assignment.workspaceId,
      action: 'role.granted',
      targetType: 'role_assignment',
      targetId: assignment.id,
      payload: GrantRole.auditPayload(assignment),
    });

    return assignment;
  }

  /** The audit payload shared by granting and removing access. */
  static auditPayload(assignment: RoleAssignmentRecord): Record<string, unknown> {
    const { role, customRole, permission } = assignment;

    return {
      user_id: assignment.userId,
      ...(role ? { role } : {}),
      ...(customRole ? { custom_role_id: customRole.id, custom_role: customRole.name } : {}),
      ...(permission ? { permission } : {}),
      scope_type: assignment.scopeType,
      scope_id: assignment.scopeId,
    };
  }

  private async ensureMayGrant(actor: User, scope: Scope, given: AssignedAccess, email: string): Promise<void> {
    const decision = await this.access.decideGrant(actor, {
      ...(await this.rules.of(given)),
      target: scope,
      grantee_is_candidate:
        scope.type === 'election' && (await this.candidates.isCandidateByEmail(scope.election_id, email)),
    });
    if (decision.outcome === 'allow') {
      return;
    }

    switch (decision.reason) {
      case 'candidate_conflict':
        throw new InvalidInputError('A candidate in this election cannot hold a role in it.');
      case 'scope_mismatch':
        throw new InvalidInputError('That access cannot be held at this level.');
      case 'exceeds_own_access':
        throw new ForbiddenError('You cannot give access beyond what you hold or could assign.');
      default:
        throw new ForbiddenError('You cannot assign this role.');
    }
  }

  /** The custom role named in the input. It must be shared or belong to the workspace. */
  private async customRole(input: AccessInput, workspaceId: string | null): Promise<CustomRole | null> {
    if ([input.role, input.customRoleId, input.permission].filter(Boolean).length !== 1) {
      throw new InvalidInputError('Choose one role or one permission.');
    }
    if (!input.customRoleId) {
      return null;
    }

    const role = await this.customRoles.findById(input.customRoleId);
    if (!role || (role.workspaceId !== null && role.workspaceId !== workspaceId)) {
      throw new InvalidInputError('That custom role is not available here.');
    }

    return role;
  }

  /** Roles go on the scope they are made for. A single permission goes on the election when one is given. */
  private async scopeFor(
    workspaceId: string,
    input: AccessInput & { electionId?: string | undefined },
    customRole: CustomRole | null,
  ): Promise<Scope> {
    const builtIn = this.access.catalog().roles.find((entry) => entry.role === input.role);
    const level = builtIn?.scope_type ?? customRole?.scopeType ?? (input.electionId ? 'election' : 'workspace');
    if (level === 'system') {
      throw new InvalidInputError('System roles are assigned outside workspaces.');
    }
    if (level === 'workspace') {
      return Scopes.workspace(workspaceId);
    }
    if (!input.electionId) {
      throw new InvalidInputError('Choose the election this role is for.');
    }

    const election = await this.elections.findById(input.electionId);
    if (!election || election.workspaceId !== workspaceId) {
      throw new InvalidInputError('That election is not in this workspace.');
    }

    return Scopes.forElection(election);
  }

  private async findOrCreateUser(email: string, name: string | undefined): Promise<User> {
    const existing = await this.users.findByEmail(email);
    if (existing) {
      return existing;
    }

    const trimmed = name?.trim().replace(/\s+/g, ' ');
    if (!trimmed) {
      throw new InvalidInputError('This person has no account yet. Add their name to create one.');
    }

    const user: User = {
      id: this.ids.next(),
      email,
      name: trimmed.slice(0, 120),
      sample: false,
      createdAt: this.clock.now().toISOString(),
    };
    await this.users.create(user);

    return user;
  }
}
