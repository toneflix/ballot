import type { AccessControl } from '../access/access-control';
import type { AccessRules } from '../access/access-rules';
import { type Scope, Scopes } from '../access/rbac';
import type { RoleAssignmentRecord, User } from '../shared/entities';
import { ForbiddenError, InvalidInputError, NotFoundError } from '../shared/errors';
import type { AuditTrail, RoleAssignmentRepository } from '../shared/ports';
import { GrantRole } from './grant-role';

/** Removes a role or a single permission. Whoever may assign it may also remove it. */
export class RevokeRole {
  constructor(
    private readonly assignments: RoleAssignmentRepository,
    private readonly access: AccessControl,
    private readonly rules: AccessRules,
    private readonly audit: AuditTrail,
  ) {}

  async execute(actor: User, assignmentId: string): Promise<void> {
    const assignment = await this.assignments.findById(assignmentId);
    if (!assignment) {
      throw new NotFoundError('Role assignment not found.');
    }

    const decision = await this.access.decideGrant(actor, {
      ...(await this.rules.of(assignment)),
      target: this.scopeOf(assignment),
      grantee_is_candidate: false,
    });
    if (decision.outcome === 'deny') {
      throw new ForbiddenError('You cannot remove this role.');
    }
    await this.ensureNotLast(assignment);

    await this.assignments.delete(assignment.id);
    await this.audit.record({
      actorId: actor.id,
      workspaceId: assignment.workspaceId,
      action: 'role.revoked',
      targetType: 'role_assignment',
      targetId: assignment.id,
      payload: GrantRole.auditPayload(assignment),
    });
  }

  /** Every workspace keeps an owner, and the system keeps a super admin. */
  private async ensureNotLast({ role, scopeId }: RoleAssignmentRecord): Promise<void> {
    if (role !== 'owner' && role !== 'super_admin') {
      return;
    }

    if ((await this.assignments.countAt(role, scopeId)) <= 1) {
      throw new InvalidInputError(
        role === 'owner'
          ? 'A workspace needs at least one owner. Add another owner first.'
          : 'The system needs at least one super admin. Add another one first.',
      );
    }
  }

  private scopeOf({ scopeType, scopeId, workspaceId }: RoleAssignmentRecord): Scope {
    if (scopeType === 'system') {
      return Scopes.system();
    }
    if (!workspaceId || !scopeId) {
      throw new NotFoundError('Role assignment not found.');
    }

    return scopeType === 'election' ? Scopes.forElection({ id: scopeId, workspaceId }) : Scopes.workspace(workspaceId);
  }
}
