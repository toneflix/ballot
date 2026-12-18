import type { User } from '../shared/entities';
import type { Page, PageRequest } from '../shared/pagination';
import type { BallotBox } from '../voting/ports';
import type { ElectionAccess } from './election-access';
import type { RosterEntry } from './entities';
import type { AccreditationRepository, IdReviewRepository, VoterListReader } from './ports';

export interface AccreditationOverview {
  listed: number;
  accredited: number;
  voted: number;
  pendingReviews: number;
}

/** Turnout figures for organizers, and the who-voted roster that only umpires can read. */
export class UmpireConsole {
  constructor(
    private readonly elections: ElectionAccess,
    private readonly voters: VoterListReader,
    private readonly accreditations: AccreditationRepository,
    private readonly reviews: IdReviewRepository,
    private readonly box: BallotBox,
  ) {}

  async overview(user: User, electionId: string): Promise<AccreditationOverview> {
    const election = await this.elections.require(user, electionId, 'view_election');

    const [listed, accredited, voted, pendingReviews] = await Promise.all([
      this.voters.countListed(election.id),
      this.accreditations.countForElection(election.id),
      this.box.turnout(election.id),
      this.reviews.countPending(election.id),
    ]);

    return { listed, accredited, voted, pendingReviews };
  }

  async roster(
    user: User,
    electionId: string,
    query: string | undefined,
    page: PageRequest,
  ): Promise<Page<RosterEntry>> {
    const election = await this.elections.require(user, electionId, 'view_participation');

    const roster = await this.voters.roster(election.id, query?.trim() || undefined, page);
    const voted = await this.box.votedOn(
      election.id,
      roster.items.map((entry) => entry.id),
    );

    return { ...roster, items: roster.items.map((entry) => ({ ...entry, votedOn: voted[entry.id] ?? null })) };
  }
}
