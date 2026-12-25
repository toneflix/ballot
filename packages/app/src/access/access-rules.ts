import type { AssignedAccess } from '../shared/entities';
import { InvalidInputError, NotFoundError } from '../shared/errors';
import type { CustomRoleRepository } from '../shared/ports';
import type { Access } from './rbac';

/** Turns a stored assignment's access into the rules the authorizer reads. */
export class AccessRules {
  constructor(private readonly customRoles: CustomRoleRepository) {}

  async of({ role, customRole, permission }: AssignedAccess): Promise<Access> {
    if (role) {
      return { role };
    }
    if (permission) {
      return { permission };
    }
    if (!customRole) {
      throw new InvalidInputError('Choose a role or a permission.');
    }

    const found = await this.customRoles.findById(customRole.id);
    if (!found) {
      throw new NotFoundError('Custom role not found.');
    }

    return { custom_role: { scope_type: found.scopeType, permissions: found.permissions } };
  }
}
