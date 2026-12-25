import type { AccessControl } from '../access/access-control';
import { type Permission, Scopes } from '../access/rbac';
import type { User } from '../shared/entities';
import { ForbiddenError } from '../shared/errors';

/** Resets need a super admin and the deployment's reset flag. */
export class ResetPolicy {
  private static readonly PERMISSION: Permission = 'assign_system_roles';

  constructor(
    private readonly access: AccessControl,
    readonly enabled: boolean,
  ) {}

  allows(user: User): Promise<boolean> {
    return this.access.can(user, ResetPolicy.PERMISSION, Scopes.system());
  }

  async ensure(user: User): Promise<void> {
    if (!(await this.allows(user))) {
      throw new ForbiddenError();
    }
    if (!this.enabled) {
      throw new ForbiddenError('Resets are turned off for this deployment.');
    }
  }
}
