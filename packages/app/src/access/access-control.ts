import type { User } from '../shared/entities';
import { ForbiddenError } from '../shared/errors';
import type { Authorizer, RoleAssignmentRepository } from '../shared/ports';
import type { Permission, Scope } from './rbac';

/** Loads a user's relevant role assignments and asks the domain authorizer. Use cases call only this. */
export class AccessControl {
  constructor(
    private readonly assignments: RoleAssignmentRepository,
    private readonly authorizer: Authorizer,
  ) {}

  async can(user: User, permission: Permission, scope: Scope): Promise<boolean> {
    const assignments = await this.assignments.forUserAt(user.id, scope);

    return this.authorizer.decide(assignments, permission, scope).outcome === 'allow';
  }

  async ensure(user: User, permission: Permission, scope: Scope): Promise<void> {
    if (!(await this.can(user, permission, scope))) {
      throw new ForbiddenError();
    }
  }

  /** True when the permission holds on every child of `within`, from a role held at `within` or wider. */
  async canAcross(user: User, permission: Permission, within: Scope): Promise<boolean> {
    const assignments = await this.assignments.forUserAt(user.id, within);

    return this.authorizer.decideAcross(assignments, permission, within).outcome === 'allow';
  }

  async permissionsAt(user: User, scope: Scope): Promise<Permission[]> {
    const assignments = await this.assignments.forUserAt(user.id, scope);

    return this.authorizer.permissionsAt(assignments, scope);
  }
}
