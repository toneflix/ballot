import type { AccessControl } from '../access/access-control';
import { Scopes } from '../access/rbac';
import type { User, Workspace } from '../shared/entities';
import type { Page, PageRequest } from '../shared/pagination';
import type { WorkspaceRepository } from '../shared/ports';

/** Every workspace for system roles that can view them all, otherwise the ones the user belongs to. */
export class ListWorkspaces {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly access: AccessControl,
  ) {}

  async execute(user: User, page: PageRequest): Promise<Page<Workspace>> {
    if (await this.access.canAcross(user, 'view_workspace', Scopes.system())) {
      return this.workspaces.list(page);
    }

    return this.workspaces.listForMember(user.id, page);
  }
}
