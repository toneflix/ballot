import type { AccessControl } from '../access/access-control';
import { Scopes } from '../access/rbac';
import type { User } from '../shared/entities';
import type { Page, PageRequest } from '../shared/pagination';
import type { GetWorkspace } from '../workspaces/get-workspace';
import type { AuditEvent, AuditLog } from './audit-event';

/** A workspace's audit events, newest first, optionally only those about one target such as an election. */
export class ListWorkspaceAudit {
  constructor(
    private readonly getWorkspace: GetWorkspace,
    private readonly log: AuditLog,
    private readonly access: AccessControl,
  ) {}

  async execute(
    user: User,
    workspaceIdOrSlug: string,
    page: PageRequest,
    targetId?: string,
  ): Promise<Page<AuditEvent>> {
    const { workspace } = await this.getWorkspace.execute(user, workspaceIdOrSlug);
    await this.access.ensure(user, 'view_workspace_audit', Scopes.workspace(workspace.id));

    return this.log.listForWorkspace(workspace.id, page, targetId);
  }
}
