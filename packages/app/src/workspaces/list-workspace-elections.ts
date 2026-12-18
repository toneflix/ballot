import type { AccessControl } from '../access/access-control';
import { Scopes } from '../access/rbac';
import type { Election, User } from '../shared/entities';
import type { Page, PageRequest } from '../shared/pagination';
import type { ElectionRepository } from '../shared/ports';
import type { GetWorkspace } from './get-workspace';

/** All elections for workspace-wide roles, otherwise only those the user holds an election role on. */
export class ListWorkspaceElections {
  constructor(
    private readonly getWorkspace: GetWorkspace,
    private readonly elections: ElectionRepository,
    private readonly access: AccessControl,
  ) {}

  async execute(user: User, workspaceIdOrSlug: string, page: PageRequest): Promise<Page<Election>> {
    const { workspace } = await this.getWorkspace.execute(user, workspaceIdOrSlug);

    if (await this.access.canAcross(user, 'view_election', Scopes.workspace(workspace.id))) {
      return this.elections.listForWorkspace(workspace.id, page);
    }

    return this.elections.listForMember(user.id, workspace.id, page);
  }
}
