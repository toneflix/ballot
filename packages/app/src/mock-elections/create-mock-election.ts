import type { AccessControl } from '../access/access-control';
import { Scopes } from '../access/rbac';
import { BallotLimits } from '../elections/ballot-limits';
import { ElectionDetails } from '../elections/election-details';
import type { ElectionFinder } from '../elections/election-finder';
import { ElectionSlug } from '../elections/election-slug';
import type { Candidate, Office } from '../elections/entities';
import type { CandidateRepository, OfficeRepository } from '../elections/ports';
import type { MemberNormalizer } from '../registry/ports';
import type { Election, User, Workspace } from '../shared/entities';
import { InvalidInputError } from '../shared/errors';
import type { AuditTrail, Clock, ElectionRepository, IdGenerator } from '../shared/ports';
import type { GetWorkspace } from '../workspaces/get-workspace';
import type { MockStage, MockVoter } from './entities';
import { SAMPLE_BALLOT } from './mock-ballot';
import type { MockElectionRepository } from './ports';

export interface MockElectionInput {
  title: string;
  stage: MockStage;
  /** How many simulated voters to list. */
  voters: number;
  /** People who vote by hand. The creator is always one. */
  testerEmails: string[];
  /** An election in the same workspace whose offices and candidates to copy. */
  copyFrom: string | null;
}

/** Sets up a rehearsal: a ballot, simulated voters and testers, kept apart from the member registry. */
export class CreateMockElection {
  static readonly MAX_VOTERS = 500;
  static readonly MAX_TESTERS = 20;

  constructor(
    private readonly getWorkspace: GetWorkspace,
    private readonly finder: ElectionFinder,
    private readonly elections: ElectionRepository,
    private readonly offices: OfficeRepository,
    private readonly candidates: CandidateRepository,
    private readonly mocks: MockElectionRepository,
    private readonly normalizer: MemberNormalizer,
    private readonly access: AccessControl,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(user: User, workspaceIdOrSlug: string, input: MockElectionInput): Promise<Election> {
    const { workspace } = await this.getWorkspace.execute(user, workspaceIdOrSlug);
    await this.access.ensure(user, 'create_election', Scopes.workspace(workspace.id));

    if (!Number.isInteger(input.voters) || input.voters < 1 || input.voters > CreateMockElection.MAX_VOTERS) {
      throw new InvalidInputError(`Pick between 1 and ${CreateMockElection.MAX_VOTERS} simulated voters.`);
    }

    const id = this.ids.next();
    const details = ElectionDetails.clean({ title: input.title, opensAt: null, closesAt: null });
    const election: Election = {
      id,
      workspaceId: workspace.id,
      slug: await ElectionSlug.unique(this.elections, details.title, id),
      ...details,
      status: input.stage,
      sample: false,
      mock: true,
      createdAt: this.clock.now().toISOString(),
    };
    const ballot = input.copyFrom ? await this.copyBallot(user, input.copyFrom, election) : this.sampleBallot(election);

    await this.mocks.create({
      election,
      ...ballot,
      voters: [...this.testers(user, workspace, input.testerEmails), ...this.simulated(input.voters)],
      umpire: { userId: user.id, assignmentId: this.ids.next() },
    });
    await this.audit.record({
      actorId: user.id,
      workspaceId: workspace.id,
      action: 'mock_election.created',
      targetType: 'election',
      targetId: election.id,
      payload: { title: election.title, slug: election.slug, voters: input.voters, copied_from: input.copyFrom },
    });

    return election;
  }

  private sampleBallot(election: Election): { offices: Office[]; candidates: Candidate[] } {
    const offices = SAMPLE_BALLOT.map(({ title }, position) => ({
      id: this.ids.next(),
      electionId: election.id,
      title,
      seats: 1,
      allowAbstain: true,
      position,
      createdAt: election.createdAt,
    }));
    const candidates = offices.flatMap((office, index) =>
      (SAMPLE_BALLOT[index]?.candidates ?? []).map((name, position) =>
        this.candidate(office, { name, statement: null, position }),
      ),
    );

    return { offices, candidates };
  }

  /** Copies names and statements only, so the mock never shares photos or member records with its source. */
  private async copyBallot(user: User, sourceId: string, election: Election) {
    const source = await this.finder.find(user, sourceId, 'view_election');
    if (source.workspaceId !== election.workspaceId) {
      throw new InvalidInputError('Copy the ballot from an election in this workspace.');
    }

    const [sourceOffices, sourceCandidates] = await Promise.all([
      this.offices.listForElection(source.id, BallotLimits.MAX_OFFICES),
      this.candidates.listForElection(source.id, BallotLimits.MAX_CANDIDATES),
    ]);
    if (sourceOffices.length === 0) {
      throw new InvalidInputError('That election has no offices to copy yet.');
    }

    const copies = new Map(
      sourceOffices.map((office): [string, Office] => [
        office.id,
        { ...office, id: this.ids.next(), electionId: election.id, createdAt: election.createdAt },
      ]),
    );
    const candidates = sourceCandidates.flatMap((candidate) => {
      const office = copies.get(candidate.officeId);

      return office ? [this.candidate(office, candidate)] : [];
    });

    return { offices: [...copies.values()], candidates };
  }

  private candidate(office: Office, from: Pick<Candidate, 'name' | 'statement' | 'position'>): Candidate {
    return {
      id: this.ids.next(),
      electionId: office.electionId,
      officeId: office.id,
      memberId: null,
      name: from.name,
      photoKey: null,
      statement: from.statement,
      position: from.position,
      createdAt: office.createdAt,
    };
  }

  private testers(user: User, workspace: Workspace, emails: string[]): MockVoter[] {
    const people = [user.email, ...emails].map((email) => ({
      full_name: email === user.email ? user.name : (email.split('@')[0] ?? email),
      email,
    }));
    const testers = new Map<string, MockVoter>();

    for (const [index, record] of this.normalizer.normalize(workspace.phoneRegion, people).entries()) {
      if (!record.valid || !record.email) {
        throw new InvalidInputError(`“${people[index]?.email}” is not a valid email address.`);
      }
      if (!testers.has(record.email)) {
        testers.set(record.email, this.voter(record.full_name ?? record.email, record.email));
      }
    }
    if (testers.size > CreateMockElection.MAX_TESTERS) {
      throw new InvalidInputError(`A mock election can have up to ${CreateMockElection.MAX_TESTERS} testers.`);
    }

    return [...testers.values()];
  }

  private simulated(count: number): MockVoter[] {
    return Array.from({ length: count }, (_, index) =>
      this.voter(`Simulated Voter ${String(index + 1).padStart(3, '0')}`, null),
    );
  }

  private voter(fullName: string, email: string | null): MockVoter {
    return { memberId: this.ids.next(), entryId: this.ids.next(), fullName, email, simulated: email === null };
  }
}
