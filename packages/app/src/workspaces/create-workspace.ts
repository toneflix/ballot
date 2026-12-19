import type { AccessControl } from '../access/access-control';
import { Scopes } from '../access/rbac';
import type { MemberNormalizer } from '../registry/ports';
import type { User, Workspace } from '../shared/entities';
import { ConflictError } from '../shared/errors';
import type { AuditTrail, Clock, IdGenerator, WorkspaceRepository } from '../shared/ports';
import { WorkspaceProfile, type WorkspaceProfileInput } from './workspace-profile';

export interface CreateWorkspaceInput extends WorkspaceProfileInput {
  slug: string;
}

/** System admins create workspaces; owners are assigned afterwards through GrantRole. */
export class CreateWorkspace {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly normalizer: MemberNormalizer,
    private readonly access: AccessControl,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(user: User, input: CreateWorkspaceInput): Promise<Workspace> {
    await this.access.ensure(user, 'create_workspace', Scopes.system());

    const slug = WorkspaceProfile.slug(input.slug);
    const profile = WorkspaceProfile.clean(input, this.normalizer.phoneRegions());

    if (await this.workspaces.findBySlug(slug)) {
      throw new ConflictError('Another workspace already uses that address.');
    }

    const workspace: Workspace = {
      id: this.ids.next(),
      slug,
      ...profile,
      sample: false,
      createdAt: this.clock.now().toISOString(),
    };

    await this.workspaces.create(workspace);
    await this.audit.record({
      actorId: user.id,
      workspaceId: workspace.id,
      action: 'workspace.created',
      targetType: 'workspace',
      targetId: workspace.id,
      payload: { slug, name: workspace.name },
    });

    return workspace;
  }
}
