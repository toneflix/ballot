import type { User } from '../shared/entities';
import { BallotLimits } from './ballot-limits';
import type { ElectionFinder } from './election-finder';
import type { OfficeWithCandidates } from './entities';
import type { CandidateRepository, OfficeRepository } from './ports';

/** The election's offices, each with its candidates, in ballot order. */
export class GetBallot {
  constructor(
    private readonly finder: ElectionFinder,
    private readonly offices: OfficeRepository,
    private readonly candidates: CandidateRepository,
  ) {}

  async execute(user: User, electionId: string): Promise<OfficeWithCandidates[]> {
    const election = await this.finder.find(user, electionId, 'view_election');
    const [offices, candidates] = await Promise.all([
      this.offices.listForElection(election.id, BallotLimits.MAX_OFFICES),
      this.candidates.listForElection(election.id, BallotLimits.MAX_CANDIDATES),
    ]);

    return offices.map((office) => ({
      ...office,
      candidates: candidates.filter((candidate) => candidate.officeId === office.id),
    }));
  }
}
