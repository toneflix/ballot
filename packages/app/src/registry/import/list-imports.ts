import type { AccessControl } from '../../access/access-control';
import { Scopes } from '../../access/rbac';
import type { User } from '../../shared/entities';
import type { Page, PageRequest } from '../../shared/pagination';
import type { GetWorkspace } from '../../workspaces/get-workspace';
import type { ImportJobRepository } from '../ports';
import type { ImportJob } from './entities';

export class ListImports {
  constructor(
    private readonly getWorkspace: GetWorkspace,
    private readonly jobs: ImportJobRepository,
    private readonly access: AccessControl,
  ) {}

  async execute(user: User, workspaceIdOrSlug: string, page: PageRequest): Promise<Page<ImportJob>> {
    const { workspace } = await this.getWorkspace.execute(user, workspaceIdOrSlug);
    await this.access.ensure(user, 'read_import_status', Scopes.workspace(workspace.id));

    return this.jobs.list(workspace.id, page);
  }
}
