import type { AccessControl } from '../access/access-control';
import { type Role, type Scope, Scopes } from '../access/rbac';
import type { CandidateRepository } from '../elections/ports';
import type { RoleAssignmentRecord, User } from '../shared/entities';
import { ConflictError, ForbiddenError, InvalidInputError } from '../shared/errors';
import type {
  AuditTrail,
  Authorizer,
  Clock,
  ElectionRepository,
  IdGenerator,
  RoleAssignmentRepository,
  UserRepository,
} from '../shared/ports';
import type { GetWorkspace } from './get-workspace';

export interface GrantRoleInput {
  email: string;
  /** Needed only when the person has no account yet. */
  name?: string | undefined;
  role: Role;
  electionId?: string | undefined;
}

const WORKSPACE_ROLES: Role[] = ['owner', 'admin', 'registrar'];
const ELECTION_ROLES: Role[] = ['election_manager', 'umpire', 'accreditation_officer', 'observer'];

/** Assigns a workspace or election role by email, creating the person's account when they have none. */
export class GrantRole {
  constructor(
    private readonly getWorkspace: GetWorkspace,
    private readonly elections: ElectionRepository,
    private readonly candidates: CandidateRepository,
    private readonly users: UserRepository,
    private readonly assignments: RoleAssignmentRepository,
    private readonly access: AccessControl,
    private readonly authorizer: Authorizer,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(actor: User, workspaceIdOrSlug: string, input: GrantRoleInput): Promise<RoleAssignmentRecord> {
    const { workspace } = await this.getWorkspace.execute(actor, workspaceIdOrSlug);
    const email = input.email.trim().toLowerCase();

    const scope = await this.scopeFor(workspace.id, input);
    const granteeIsCandidate =
      scope.type === 'election' && (await this.candidates.isCandidateByEmail(scope.election_id, email));
    const actorAssignments = await this.access.assignmentsAt(actor, scope);
    const decision = this.authorizer.decideGrant(actorAssignments, {
      role: input.role,
      target: scope,
      grantee_is_candidate: granteeIsCandidate,
    });
    if (decision.outcome === 'deny') {
      throw decision.reason === 'candidate_conflict'
        ? new InvalidInputError('A candidate in this election cannot hold a role in it.')
        : new ForbiddenError('You cannot assign this role.');
    }

    const grantee = await this.findOrCreateUser(email, input.name);
    const now = this.clock.now().toISOString();
    const assignment: RoleAssignmentRecord = {
      id: this.ids.next(),
      userId: grantee.id,
      role: input.role,
      scopeType: scope.type,
      scopeId: scope.type === 'election' ? scope.election_id : workspace.id,
      workspaceId: workspace.id,
      grantedBy: actor.id,
      createdAt: now,
    };

    if (!(await this.assignments.create(assignment))) {
      throw new ConflictError(`${grantee.name} already holds this role.`);
    }
    await this.audit.record({
      actorId: actor.id,
      workspaceId: workspace.id,
      action: 'role.granted',
      targetType: 'role_assignment',
      targetId: assignment.id,
      payload: { user_id: grantee.id, role: assignment.role, scope_type: scope.type, scope_id: assignment.scopeId },
    });

    return assignment;
  }

  private async scopeFor(workspaceId: string, input: GrantRoleInput): Promise<Scope> {
    if (WORKSPACE_ROLES.includes(input.role)) {
      return Scopes.workspace(workspaceId);
    }
    if (!ELECTION_ROLES.includes(input.role)) {
      throw new InvalidInputError('System roles are assigned outside workspaces.');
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
