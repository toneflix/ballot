import type { AccessControl } from '../access/access-control';
import { type Permission, Scopes } from '../access/rbac';
import type { Election, User } from '../shared/entities';
import { ForbiddenError, NotFoundError } from '../shared/errors';
import type { ElectionRepository } from '../shared/ports';

/**
 * Loads an election the user may act on. Users who cannot even view it get not-found,
 * so election ids cannot be probed; viewers without the permission get forbidden.
 */
export class ElectionFinder {
  constructor(
    private readonly elections: ElectionRepository,
    private readonly access: AccessControl,
  ) {}

  async find(user: User, electionId: string, permission: Permission): Promise<Election> {
    const { election, permissions } = await this.withPermissions(user, electionId);
    if (!permissions.includes(permission)) {
      throw new ForbiddenError();
    }

    return election;
  }

  async withPermissions(user: User, electionId: string): Promise<{ election: Election; permissions: Permission[] }> {
    const election = await this.elections.findById(electionId);
    const permissions = election ? await this.access.permissionsAt(user, Scopes.forElection(election)) : [];
    if (!election || !permissions.includes('view_election')) {
      throw new NotFoundError('Election not found.');
    }

    return { election, permissions };
  }
}
