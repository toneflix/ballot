import type { CustomRole, User } from '../shared/entities';
import { ConflictError, ForbiddenError, InvalidInputError, NotFoundError } from '../shared/errors';
import type { Page, PageRequest } from '../shared/pagination';
import type { AuditTrail, Clock, CustomRoleRepository, IdGenerator } from '../shared/ports';
import type { GetWorkspace } from '../workspaces/get-workspace';
import type { AccessControl } from './access-control';
import { type Permission, Scopes, type ScopeType } from './rbac';

export interface CustomRoleInput {
  name: string;
  description?: string | null | undefined;
  permissions: Permission[];
}

/** Custom roles of one workspace, and the shared ones every workspace can assign. */
export class ManageCustomRoles {
  static readonly MAX_NAME = 60;
  static readonly MAX_DESCRIPTION = 200;

  constructor(
    private readonly getWorkspace: GetWorkspace,
    private readonly roles: CustomRoleRepository,
    private readonly access: AccessControl,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async listForWorkspace(user: User, idOrSlug: string, page: PageRequest): Promise<Page<CustomRole>> {
    const { workspace } = await this.getWorkspace.execute(user, idOrSlug);

    return this.roles.listForWorkspace(workspace.id, page);
  }

  async listShared(user: User, page: PageRequest): Promise<Page<CustomRole>> {
    const permissions = await this.access.permissionsAt(user, Scopes.system());
    if (!permissions.includes('manage_system_roles') && !permissions.includes('assign_system_roles')) {
      throw new ForbiddenError();
    }

    return this.roles.listShared(page);
  }

  /** Creates a role in a workspace, or a shared one when `workspace` is null. */
  async create(
    user: User,
    workspace: string | null,
    input: CustomRoleInput & { scopeType: ScopeType },
  ): Promise<CustomRole> {
    const owner = workspace === null ? null : (await this.getWorkspace.execute(user, workspace)).workspace;
    const role: CustomRole = {
      id: this.ids.next(),
      workspaceId: owner?.id ?? null,
      scopeType: input.scopeType,
      ...this.clean(input),
      createdAt: this.clock.now().toISOString(),
    };

    await this.ensureMayDefine(user, role, role.permissions);

    if (!(await this.roles.create(role))) {
      throw this.nameTaken(role.name);
    }
    await this.record(user, 'custom_role.created', role);

    return role;
  }

  async update(user: User, id: string, input: CustomRoleInput): Promise<CustomRole> {
    const current = await this.load(user, id);
    const role: CustomRole = { ...current, ...this.clean(input) };

    await this.ensureMayDefine(user, role, [...new Set([...current.permissions, ...role.permissions])]);

    if (!(await this.roles.update(role))) {
      throw this.nameTaken(role.name);
    }
    await this.record(user, 'custom_role.updated', role);

    return role;
  }

  async remove(user: User, id: string): Promise<void> {
    const role = await this.load(user, id);

    await this.ensureMayDefine(user, role, role.permissions);

    if (!(await this.roles.deleteUnassigned(role.id))) {
      throw new ConflictError('Someone still holds this role. Remove it from them first.');
    }
    await this.record(user, 'custom_role.deleted', role);
  }

  private async load(user: User, id: string): Promise<CustomRole> {
    const role = await this.roles.findById(id);
    if (!role) {
      throw new NotFoundError('Custom role not found.');
    }
    if (role.workspaceId) {
      await this.getWorkspace.execute(user, role.workspaceId);
    }

    return role;
  }

  private async ensureMayDefine(user: User, role: CustomRole, permissions: Permission[]): Promise<void> {
    const decision = await this.access.decideDefinition(user, {
      owner: role.workspaceId ? Scopes.workspace(role.workspaceId) : Scopes.system(),
      role: { scope_type: role.scopeType, permissions },
    });
    if (decision.outcome === 'allow') {
      return;
    }

    switch (decision.reason) {
      case 'scope_mismatch':
        throw new InvalidInputError('Some of these permissions cannot be part of a role at this level.');
      case 'exceeds_own_access':
        throw new ForbiddenError('A role cannot include permissions you could not give someone yourself.');
      default:
        throw new ForbiddenError('You cannot manage custom roles here.');
    }
  }

  private clean(input: CustomRoleInput): Pick<CustomRole, 'name' | 'description' | 'permissions'> {
    const name = input.name.trim().replace(/\s+/g, ' ');
    const permissions = [...new Set(input.permissions)];
    if (!name || name.length > ManageCustomRoles.MAX_NAME) {
      throw new InvalidInputError(`Give the role a name of up to ${ManageCustomRoles.MAX_NAME} characters.`);
    }
    if (permissions.length === 0) {
      throw new InvalidInputError('Choose at least one permission.');
    }

    return {
      name,
      description: input.description?.trim().slice(0, ManageCustomRoles.MAX_DESCRIPTION) || null,
      permissions,
    };
  }

  private nameTaken(name: string): ConflictError {
    return new ConflictError(`There is already a custom role called ${name}.`);
  }

  private record(user: User, action: string, role: CustomRole): Promise<void> {
    return this.audit.record({
      actorId: user.id,
      workspaceId: role.workspaceId,
      action,
      targetType: 'custom_role',
      targetId: role.id,
      payload: { name: role.name, scope_type: role.scopeType, permissions: role.permissions },
    });
  }
}
