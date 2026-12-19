import type { AccessControl } from '../access/access-control';
import { Scopes } from '../access/rbac';
import type { StoredFile } from '../accreditation/entities';
import type { User, Workspace } from '../shared/entities';
import { NotFoundError } from '../shared/errors';
import type { AuditTrail, IdGenerator } from '../shared/ports';
import type { GetWorkspace } from '../workspaces/get-workspace';
import type { Branding, BrandingRepository, LogoStore } from './branding';
import { ColorScheme } from './color-scheme';
import { LogoFile } from './logo-file';

/** Turns a workspace's stored branding into what pages need. Public pages reach it through their election. */
export class GetBranding {
  constructor(
    private readonly getWorkspace: GetWorkspace,
    private readonly branding: BrandingRepository,
  ) {}

  async execute(user: User, workspaceIdOrSlug: string): Promise<Branding> {
    const { workspace } = await this.getWorkspace.execute(user, workspaceIdOrSlug);

    return this.of(workspace);
  }

  async of(workspace: Workspace): Promise<Branding> {
    const record = await this.branding.find(workspace.id);
    const scheme = ColorScheme.fromStored(record?.colorScheme ?? null);
    const version = record?.logoKey?.split('/').at(-1);

    return {
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      colorScheme: scheme.value,
      palette: scheme.palette(),
      logoPath: version ? `/public/workspaces/${workspace.id}/logo/${version}` : null,
    };
  }
}

/** Loads a workspace the user may rebrand. */
class BrandableWorkspace {
  constructor(
    private readonly getWorkspace: GetWorkspace,
    private readonly access: AccessControl,
  ) {}

  async load(user: User, workspaceIdOrSlug: string): Promise<Workspace> {
    const { workspace } = await this.getWorkspace.execute(user, workspaceIdOrSlug);
    await this.access.ensure(user, 'manage_workspace', Scopes.workspace(workspace.id));

    return workspace;
  }
}

export class SetColorScheme {
  private readonly brandable: BrandableWorkspace;

  constructor(
    getWorkspace: GetWorkspace,
    access: AccessControl,
    private readonly branding: BrandingRepository,
    private readonly getBranding: GetBranding,
    private readonly audit: AuditTrail,
  ) {
    this.brandable = new BrandableWorkspace(getWorkspace, access);
  }

  async execute(user: User, workspaceIdOrSlug: string, value: string): Promise<Branding> {
    const workspace = await this.brandable.load(user, workspaceIdOrSlug);
    const scheme = ColorScheme.parse(value);

    await this.branding.setColorScheme(workspace.id, scheme.value);
    await this.audit.record({
      actorId: user.id,
      workspaceId: workspace.id,
      action: 'branding.color_scheme_set',
      targetType: 'workspace',
      targetId: workspace.id,
      payload: { color_scheme: scheme.value },
    });

    return this.getBranding.of(workspace);
  }
}

/** Replaces the workspace logo; the old file is deleted once the new one is in place. */
export class SetLogo {
  private readonly brandable: BrandableWorkspace;

  constructor(
    getWorkspace: GetWorkspace,
    access: AccessControl,
    private readonly branding: BrandingRepository,
    private readonly logos: LogoStore,
    private readonly getBranding: GetBranding,
    private readonly ids: IdGenerator,
    private readonly audit: AuditTrail,
  ) {
    this.brandable = new BrandableWorkspace(getWorkspace, access);
  }

  async upload(user: User, workspaceIdOrSlug: string, body: ArrayBuffer, contentType: string): Promise<Branding> {
    const workspace = await this.brandable.load(user, workspaceIdOrSlug);
    const file = LogoFile.read(body, contentType);
    const previous = (await this.branding.find(workspace.id))?.logoKey ?? null;
    const key = `workspaces/${workspace.id}/logo/${this.ids.next()}`;

    await this.logos.put(key, { body: file.body, contentType: file.contentType });
    await this.branding.setLogoKey(workspace.id, key);
    if (previous) {
      await this.logos.delete(previous);
    }
    await this.recordChange(user, workspace, 'branding.logo_set');

    return this.getBranding.of(workspace);
  }

  async remove(user: User, workspaceIdOrSlug: string): Promise<Branding> {
    const workspace = await this.brandable.load(user, workspaceIdOrSlug);
    const previous = (await this.branding.find(workspace.id))?.logoKey ?? null;

    await this.branding.setLogoKey(workspace.id, null);
    if (previous) {
      await this.logos.delete(previous);
      await this.recordChange(user, workspace, 'branding.logo_removed');
    }

    return this.getBranding.of(workspace);
  }

  private recordChange(user: User, workspace: Workspace, action: string): Promise<void> {
    return this.audit.record({
      actorId: user.id,
      workspaceId: workspace.id,
      action,
      targetType: 'workspace',
      targetId: workspace.id,
      payload: {},
    });
  }
}

/** Serves the current logo; an old version or a missing file reads as not found. */
export class GetLogo {
  constructor(
    private readonly branding: BrandingRepository,
    private readonly logos: LogoStore,
  ) {}

  async execute(workspaceId: string, version: string): Promise<StoredFile> {
    const key = (await this.branding.find(workspaceId))?.logoKey;
    const logo = key?.endsWith(`/${version}`) ? await this.logos.get(key) : null;
    if (!logo) {
      throw new NotFoundError('Logo not found.');
    }

    return logo;
  }
}
