import type { AccessControl } from '../access/access-control';
import { Scopes } from '../access/rbac';
import type { ElectionFinder } from '../elections/election-finder';
import type { AssignedRole, User } from '../shared/entities';
import type { Page, PageRequest } from '../shared/pagination';
import type { RoleAssignmentRepository } from '../shared/ports';
import type { GetWorkspace } from './get-workspace';

/** Who holds which access system-wide, in a workspace and its elections, or on one election. */
export class ListRoleAssignments {
  constructor(
    private readonly getWorkspace: GetWorkspace,
    private readonly elections: ElectionFinder,
    private readonly assignments: RoleAssignmentRepository,
    private readonly access: AccessControl,
  ) {}

  async forSystem(user: User, page: PageRequest): Promise<Page<AssignedRole>> {
    await this.access.ensure(user, 'assign_system_roles', Scopes.system());

    return this.assignments.listOnSystem(page);
  }

  async forWorkspace(user: User, idOrSlug: string, page: PageRequest): Promise<Page<AssignedRole>> {
    const { workspace } = await this.getWorkspace.execute(user, idOrSlug);
    await this.access.ensure(user, 'view_workspace', Scopes.workspace(workspace.id));

    return this.assignments.listInWorkspace(workspace.id, page);
  }

  async forElection(user: User, electionId: string, page: PageRequest): Promise<Page<AssignedRole>> {
    const election = await this.elections.find(user, electionId, 'view_election');

    return this.assignments.listInWorkspace(election.workspaceId, page, election.id);
  }
}
