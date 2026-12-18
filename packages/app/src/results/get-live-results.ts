import type { AccessControl } from '../access/access-control';
import { Scopes } from '../access/rbac';
import type { User } from '../shared/entities';
import type { BallotDefinition, BallotLedger, ResultsFeed, SignedCommitment, TallyRow } from './ledger';
import type { ManagedElection } from './manage-results';
import { PublicElection } from './public-election';
import type { ResultsElection, VoterListCounter } from './results-election';

export interface LiveResults {
  found: ResultsElection;
  ballotCount: number;
  eligible: number | null;
  /** Null while the election hides tallies until close. */
  tallies: TallyRow[] | null;
  definition: BallotDefinition | null;
  latest: SignedCommitment | null;
}

/** Turnout, tallies when they may be shown, and the latest signed commitment. Interim commitments of an
 * election that hides tallies were signed without them. */
export class GetLiveResults {
  constructor(
    private readonly publicElection: PublicElection,
    private readonly ledger: BallotLedger,
    private readonly voters: VoterListCounter,
  ) {}

  async execute(electionId: string): Promise<LiveResults> {
    const found = await this.publicElection.load(electionId);
    const [snapshot, eligible] = await Promise.all([
      this.ledger.snapshot(found.election.id),
      this.voters.countEligible(found.election.id),
    ]);
    const visible = PublicElection.talliesVisible(found);

    return {
      found,
      ballotCount: snapshot.ballotCount,
      eligible,
      tallies: visible ? snapshot.tallies : null,
      definition: snapshot.definition,
      latest: snapshot.latest,
    };
  }
}

/** Opens a live feed, with tallies only when the election shows them. */
export class WatchResults {
  constructor(
    private readonly publicElection: PublicElection,
    private readonly feed: ResultsFeed,
  ) {}

  async execute(electionId: string): Promise<Response> {
    const found = await this.publicElection.load(electionId);

    return this.feed.watch(found.election.id, PublicElection.talliesVisible(found));
  }
}

/** Tallies during voting for roles that may watch them, even when the public sees only turnout. */
export class GetOfficialTallies {
  constructor(
    private readonly managed: ManagedElection,
    private readonly ledger: BallotLedger,
    private readonly voters: VoterListCounter,
    private readonly access: AccessControl,
  ) {}

  async execute(user: User, electionId: string): Promise<LiveResults> {
    const found = await this.managed.load(user, electionId);
    await this.access.ensure(user, 'watch_tallies', Scopes.forElection(found.election));

    const [snapshot, eligible] = await Promise.all([
      this.ledger.snapshot(found.election.id),
      this.voters.countEligible(found.election.id),
    ]);

    return {
      found,
      ballotCount: snapshot.ballotCount,
      eligible,
      tallies: snapshot.tallies,
      definition: snapshot.definition,
      latest: snapshot.latest,
    };
  }
}
