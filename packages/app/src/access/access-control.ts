import type { User } from '../shared/entities';
import { ForbiddenError } from '../shared/errors';
import type { Authorizer, RoleAssignmentRepository } from '../shared/ports';
import type { AccessCatalog, Decision, GrantRequest, Permission, RoleDefinition, Scope } from './rbac';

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

  /** Whether the user may give, or take away, the requested access. */
  async decideGrant(user: User, request: GrantRequest): Promise<Decision> {
    const assignments = await this.assignments.forUserAt(user.id, request.target);

    return this.authorizer.decideGrant(assignments, request);
  }

  /** Whether the user may save, or remove, a custom role with these permissions. */
  async decideDefinition(user: User, definition: RoleDefinition): Promise<Decision> {
    const assignments = await this.assignments.forUserAt(user.id, definition.owner);

    return this.authorizer.decideDefinition(assignments, definition);
  }

  catalog(): AccessCatalog {
    return this.authorizer.catalog();
  }

  /** How many people hold the permission on the election itself, through any kind of assignment. */
  countHoldersOn(electionId: string, permission: Permission): Promise<number> {
    const roles = this.catalog()
      .roles.filter((entry) => entry.scope_type === 'election' && entry.permissions.includes(permission))
      .map((entry) => entry.role);

    return this.assignments.countHoldersOn(electionId, permission, roles);
  }

  async permissionsAt(user: User, scope: Scope): Promise<Permission[]> {
    const assignments = await this.assignments.forUserAt(user.id, scope);

    return this.authorizer.permissionsAt(assignments, scope);
  }
}
