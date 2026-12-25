import type { AccessControl } from '../access/access-control';
import { Scopes } from '../access/rbac';
import type { Election, User } from '../shared/entities';
import type { AuditTrail, Clock, ElectionRepository, IdGenerator } from '../shared/ports';
import type { GetWorkspace } from '../workspaces/get-workspace';
import { ElectionDetails, type ElectionDetailsInput } from './election-details';
import { ElectionSlug } from './election-slug';

/** New elections start as drafts; moving them on is a separate step. */
export class CreateElection {
  constructor(
    private readonly getWorkspace: GetWorkspace,
    private readonly elections: ElectionRepository,
    private readonly access: AccessControl,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(user: User, workspaceIdOrSlug: string, input: ElectionDetailsInput): Promise<Election> {
    const { workspace } = await this.getWorkspace.execute(user, workspaceIdOrSlug);
    await this.access.ensure(user, 'create_election', Scopes.workspace(workspace.id));

    const id = this.ids.next();
    const details = ElectionDetails.clean(input);
    const election: Election = {
      id,
      workspaceId: workspace.id,
      slug: await ElectionSlug.unique(this.elections, details.title, id),
      ...details,
      status: 'draft',
      sample: false,
      mock: false,
      createdAt: this.clock.now().toISOString(),
    };

    await this.elections.create(election);
    await this.audit.record({
      actorId: user.id,
      workspaceId: workspace.id,
      action: 'election.created',
      targetType: 'election',
      targetId: election.id,
      payload: { title: election.title, slug: election.slug },
    });

    return election;
  }
}
