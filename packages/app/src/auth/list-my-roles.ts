import type { RoleGrant, User } from '../shared/entities';
import type { Page, PageRequest } from '../shared/pagination';
import type { RoleAssignmentRepository } from '../shared/ports';

export class ListMyRoles {
  constructor(private readonly assignments: RoleAssignmentRepository) {}

  execute(user: User, page: PageRequest, workspaceId?: string): Promise<Page<RoleGrant>> {
    return this.assignments.listForUser(user.id, page, workspaceId);
  }
}
