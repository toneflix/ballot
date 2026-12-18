import type { AccessControl } from '../access/access-control';
import { type Permission, Scopes } from '../access/rbac';
import type { User } from '../shared/entities';

/** What the user may do system-wide, such as creating workspaces. */
export class ListSystemPermissions {
  constructor(private readonly access: AccessControl) {}

  execute(user: User): Promise<Permission[]> {
    return this.access.permissionsAt(user, Scopes.system());
  }
}
