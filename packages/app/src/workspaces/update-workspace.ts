import type { AccessControl } from '../access/access-control';
import { Scopes } from '../access/rbac';
import type { MemberNormalizer } from '../registry/ports';
import type { User, Workspace } from '../shared/entities';
import type { AuditTrail, WorkspaceRepository } from '../shared/ports';
import type { GetWorkspace } from './get-workspace';
import { WorkspaceProfile, type WorkspaceProfileInput } from './workspace-profile';

export class UpdateWorkspace {
  constructor(
    private readonly getWorkspace: GetWorkspace,
    private readonly workspaces: WorkspaceRepository,
    private readonly normalizer: MemberNormalizer,
    private readonly access: AccessControl,
    private readonly audit: AuditTrail,
  ) {}

  async execute(user: User, idOrSlug: string, input: WorkspaceProfileInput): Promise<Workspace> {
    const { workspace } = await this.getWorkspace.execute(user, idOrSlug);
    await this.access.ensure(user, 'manage_workspace', Scopes.workspace(workspace.id));

    const updated = { ...workspace, ...WorkspaceProfile.clean(input, this.normalizer.phoneRegions()) };

    await this.workspaces.updateProfile(updated);
    await this.audit.record({
      actorId: user.id,
      workspaceId: workspace.id,
      action: 'workspace.updated',
      targetType: 'workspace',
      targetId: workspace.id,
      payload: { name: updated.name, country: updated.country, phone_region: updated.phoneRegion },
    });

    return updated;
  }
}
