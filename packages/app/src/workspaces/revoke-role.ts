import type { AccessControl } from '../access/access-control';
import type { Scope } from '../access/rbac';
import type { RoleAssignmentRecord, User } from '../shared/entities';
import { ForbiddenError, InvalidInputError, NotFoundError } from '../shared/errors';
import type { AuditTrail, Authorizer, RoleAssignmentRepository } from '../shared/ports';

/** Removes a workspace or election role. Whoever may assign a role may also remove it. */
export class RevokeRole {
  constructor(
    private readonly assignments: RoleAssignmentRepository,
    private readonly access: AccessControl,
    private readonly authorizer: Authorizer,
    private readonly audit: AuditTrail,
  ) {}

  async execute(actor: User, assignmentId: string): Promise<void> {
    const assignment = await this.assignments.findById(assignmentId);
    if (!assignment || assignment.scopeType === 'system' || !assignment.workspaceId || !assignment.scopeId) {
      throw new NotFoundError('Role assignment not found.');
    }

    const scope = this.scopeOf(assignment.scopeType, assignment.workspaceId, assignment.scopeId);
    const actorAssignments = await this.access.assignmentsAt(actor, scope);
    const decision = this.authorizer.decideGrant(actorAssignments, {
      role: assignment.role,
      target: scope,
      grantee_is_candidate: false,
    });
    if (decision.outcome === 'deny') {
      throw new ForbiddenError('You cannot remove this role.');
    }
    if (assignment.role === 'owner' && (await this.assignments.countAt('owner', assignment.scopeId)) <= 1) {
      throw new InvalidInputError('A workspace needs at least one owner. Add another owner first.');
    }

    await this.assignments.delete(assignment.id);
    await this.audit.record({
      actorId: actor.id,
      workspaceId: assignment.workspaceId,
      action: 'role.revoked',
      targetType: 'role_assignment',
      targetId: assignment.id,
      payload: {
        user_id: assignment.userId,
        role: assignment.role,
        scope_type: assignment.scopeType,
        scope_id: assignment.scopeId,
      },
    });
  }

  private scopeOf(scopeType: RoleAssignmentRecord['scopeType'], workspaceId: string, scopeId: string): Scope {
    return scopeType === 'election'
      ? { type: 'election', workspace_id: workspaceId, election_id: scopeId }
      : { type: 'workspace', workspace_id: workspaceId };
  }
}
