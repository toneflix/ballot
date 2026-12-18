import type { AccessControl } from '../access/access-control';
import { type Permission, Scopes } from '../access/rbac';
import type { User, Workspace } from '../shared/entities';
import { NotFoundError } from '../shared/errors';
import type { WorkspaceRepository } from '../shared/ports';

export interface WorkspaceView {
  workspace: Workspace;
  permissions: Permission[];
}

/** Finds a workspace by id or slug. Users without access get not-found, so ids cannot be probed. */
export class GetWorkspace {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly access: AccessControl,
  ) {}

  async execute(user: User, idOrSlug: string): Promise<WorkspaceView> {
    const workspace = (await this.workspaces.findById(idOrSlug)) ?? (await this.workspaces.findBySlug(idOrSlug));
    if (!workspace) {
      throw new NotFoundError('Workspace not found.');
    }

    const permissions = await this.access.permissionsAt(user, Scopes.workspace(workspace.id));
    if (!permissions.includes('view_workspace_profile')) {
      throw new NotFoundError('Workspace not found.');
    }

    return { workspace, permissions };
  }
}
