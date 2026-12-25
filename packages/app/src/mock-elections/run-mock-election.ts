import type { Permission } from '../access/rbac';
import type { ElectionFinder } from '../elections/election-finder';
import type { Election, User } from '../shared/entities';
import { ConflictError, InvalidInputError } from '../shared/errors';
import type { AuditTrail, Clock, IdGenerator } from '../shared/ports';
import type { BallotBox, BallotRules, BallotSheetReader } from '../voting/ports';
import { MOCK_STAGES, type MockStage } from './entities';
import { RandomVoter } from './mock-ballot';
import type { MockElectionRepository } from './ports';

export interface SimulatedVotes {
  cast: number;
  /** Simulated voters who have not voted yet. */
  remaining: number;
}

/** Moves a mock election through its stages, votes for its simulated voters, and removes it afterwards. */
export class RunMockElection {
  static readonly MAX_BALLOTS = 100;

  constructor(
    private readonly finder: ElectionFinder,
    private readonly mocks: MockElectionRepository,
    private readonly sheets: BallotSheetReader,
    private readonly rules: BallotRules,
    private readonly box: BallotBox,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly voter = new RandomVoter(),
  ) {}

  /** Simulated voters still to vote. */
  async remaining(user: User, electionId: string): Promise<number> {
    const election = await this.find(user, electionId, 'open_close_election');

    return this.mocks.countSimulated(election.id);
  }

  async moveTo(user: User, electionId: string, stage: MockStage): Promise<void> {
    const election = await this.find(user, electionId, 'open_close_election');
    const order: string[] = ['draft', ...MOCK_STAGES];
    const current = order.indexOf(election.status);
    if (current === -1 || order.indexOf(stage) <= current) {
      throw new InvalidInputError('A mock election only moves forward, until voting opens.');
    }
    if (!(await this.mocks.moveStage(election.id, election.status, stage))) {
      throw new ConflictError('The election changed while you were moving it. Reload and try again.');
    }

    await this.record(user, election, 'mock_election.stage_moved', { from: election.status, to: stage });
  }

  /** Ballots are cast before their voters are marked accredited, so a retry finds and finishes any left behind. */
  async castBallots(user: User, electionId: string, count: number): Promise<SimulatedVotes> {
    const election = await this.find(user, electionId, 'open_close_election');
    if (election.status !== 'open') {
      throw new InvalidInputError('Open voting before casting simulated ballots.');
    }

    const sheet = await this.sheets.forElection(election.id);
    if (sheet.offices.length === 0 || sheet.offices.some((office) => office.candidates.length === 0)) {
      throw new InvalidInputError('Every office needs a candidate before ballots can be simulated.');
    }

    const entries = await this.mocks.nextSimulated(election.id, Math.min(count, RunMockElection.MAX_BALLOTS));
    const now = this.clock.now().toISOString();
    const ballots = entries.map((entryId) => {
      const checked = this.rules.validate(sheet, this.voter.fill(sheet));
      if ('error' in checked) {
        throw new InvalidInputError('This ballot cannot be simulated.');
      }

      return { entryId, choices: checked.ok };
    });

    const cast = await this.box.castMany(election.id, { votedOn: now.slice(0, 10), sheet, ballots });
    await this.mocks.accredit(
      election.id,
      entries.map((entryId) => ({ id: this.ids.next(), entryId })),
      now,
    );
    await this.record(user, election, 'mock_election.ballots_simulated', { cast });

    return { cast, remaining: await this.mocks.countSimulated(election.id) };
  }

  async remove(user: User, electionId: string): Promise<void> {
    const election = await this.find(user, electionId, 'open_close_election');

    await this.mocks.delete(election.id);
    await this.record(user, election, 'mock_election.deleted', { title: election.title });
  }

  private async find(user: User, electionId: string, permission: Permission): Promise<Election> {
    const election = await this.finder.find(user, electionId, permission);
    if (!election.mock) {
      throw new InvalidInputError('This is not a mock election.');
    }

    return election;
  }

  private record(user: User, election: Election, action: string, payload: Record<string, unknown>) {
    return this.audit.record({
      actorId: user.id,
      workspaceId: election.workspaceId,
      action,
      targetType: 'election',
      targetId: election.id,
      payload,
    });
  }
}
