import type { AccessControl } from '../access/access-control';
import { type Permission, Scopes } from '../access/rbac';
import type { Election, User, Workspace } from '../shared/entities';
import { ForbiddenError, NotFoundError } from '../shared/errors';
import type { ElectionRepository, WorkspaceRepository } from '../shared/ports';

/** Loads elections for admin and public use cases. Admins without any view of the election get not-found. */
export class ElectionAccess {
  constructor(
    private readonly elections: ElectionRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly access: AccessControl,
  ) {}

  async find(electionId: string): Promise<{ election: Election; workspace: Workspace }> {
    const election = await this.elections.findById(electionId);
    const workspace = election ? await this.workspaces.findById(election.workspaceId) : null;
    if (!election || !workspace) {
      throw new NotFoundError('Election not found.');
    }

    return { election, workspace };
  }

  async require(user: User, electionId: string, permission: Permission): Promise<Election> {
    const election = await this.elections.findById(electionId);
    if (!election) {
      throw new NotFoundError('Election not found.');
    }

    const permissions = await this.access.permissionsAt(user, Scopes.forElection(election));
    if (!permissions.includes('view_election') && !permissions.includes(permission)) {
      throw new NotFoundError('Election not found.');
    }
    if (!permissions.includes(permission)) {
      throw new ForbiddenError();
    }

    return election;
  }
}
