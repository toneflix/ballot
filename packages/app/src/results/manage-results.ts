import type { AccessControl } from '../access/access-control';
import { type Permission, Scopes } from '../access/rbac';
import type { User } from '../shared/entities';
import { InvalidInputError, NotFoundError } from '../shared/errors';
import type { Page, PageRequest } from '../shared/pagination';
import type { AuditTrail } from '../shared/ports';
import type {
  ElectionResultsRepository,
  ResultSignature,
  ResultsElection,
  ResultsElections,
  ResultsVisibility,
} from './results-election';

/** Loads an election for a signed-in user; one they cannot see reads as not found. */
export class ManagedElection {
  constructor(
    private readonly loader: ResultsElections,
    private readonly access: AccessControl,
  ) {}

  async load(user: User, electionId: string): Promise<ResultsElection> {
    const found = await this.loader.find(electionId);
    if (!found || !(await this.access.can(user, 'view_election', Scopes.forElection(found.election)))) {
      throw new NotFoundError('Election not found.');
    }

    return found;
  }
}

/** What the user may do with one election's results. */
export class ResultPermissions {
  private static readonly RELEVANT: readonly Permission[] = ['open_close_election', 'sign_result', 'watch_tallies'];

  constructor(
    private readonly managed: ManagedElection,
    private readonly access: AccessControl,
  ) {}

  async execute(user: User, electionId: string): Promise<Permission[]> {
    const { election } = await this.managed.load(user, electionId);
    const granted = await this.access.permissionsAt(user, Scopes.forElection(election));

    return ResultPermissions.RELEVANT.filter((permission) => granted.includes(permission));
  }
}

/** The umpires who signed the final result, for anyone who can see the election. */
export class ListResultSignatures {
  constructor(
    private readonly managed: ManagedElection,
    private readonly elections: ElectionResultsRepository,
  ) {}

  async execute(user: User, electionId: string, page: PageRequest): Promise<Page<ResultSignature>> {
    const found = await this.managed.load(user, electionId);

    return this.elections.signatures(found.election.id, page);
  }
}

/** Chooses whether tallies show while voting is open. Fixed once voting starts. */
export class SetResultsVisibility {
  constructor(
    private readonly managed: ManagedElection,
    private readonly elections: ElectionResultsRepository,
    private readonly access: AccessControl,
    private readonly audit: AuditTrail,
  ) {}

  async execute(user: User, electionId: string, visibility: ResultsVisibility): Promise<void> {
    const found = await this.managed.load(user, electionId);
    await this.access.ensure(user, 'open_close_election', Scopes.forElection(found.election));

    if (!(await this.elections.setVisibility(found.election.id, visibility))) {
      throw new InvalidInputError('Results visibility is fixed once voting starts.');
    }

    await this.audit.record({
      actorId: user.id,
      workspaceId: found.election.workspaceId,
      action: 'results.visibility_set',
      targetType: 'election',
      targetId: found.election.id,
      payload: { visibility },
    });
  }
}
