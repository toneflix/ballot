import type { Permission } from '../access/rbac';
import type { VoterListRepository } from '../registry/ports';
import type { Election, User } from '../shared/entities';
import type { RoleAssignmentRepository } from '../shared/ports';
import type { ElectionFinder } from './election-finder';
import type { ElectionRules } from './entities';
import type { CandidateRepository, ElectionRulebook, OfficeRepository } from './ports';

export interface ElectionView {
  election: Election;
  permissions: Permission[];
  rules: ElectionRules;
  counts: { offices: number; candidates: number; voters: number; umpires: number };
}

/** An election with what the user may do in it and the numbers its overview shows. */
export class GetElection {
  constructor(
    private readonly finder: ElectionFinder,
    private readonly offices: OfficeRepository,
    private readonly candidates: CandidateRepository,
    private readonly voters: VoterListRepository,
    private readonly assignments: RoleAssignmentRepository,
    private readonly rulebook: ElectionRulebook,
  ) {}

  async execute(user: User, electionId: string): Promise<ElectionView> {
    const { election, permissions } = await this.finder.withPermissions(user, electionId);
    const [offices, candidates, voters, umpires] = await Promise.all([
      this.offices.countForElection(election.id),
      this.candidates.countForElection(election.id),
      this.voters.countListed(election.id),
      this.assignments.countAt('umpire', election.id),
    ]);

    return {
      election,
      permissions,
      rules: this.rulebook.rules(election.status),
      counts: { offices, candidates, voters, umpires },
    };
  }
}
