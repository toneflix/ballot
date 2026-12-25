import type { Election, User } from '../shared/entities';
import { ConflictError, InvalidInputError } from '../shared/errors';
import type { AuditTrail, Clock, ElectionRepository } from '../shared/ports';
import type { ElectionFinder } from './election-finder';
import type { ElectionStage, StageBlocker, StageChecks } from './stage-checks';

export interface StageAhead {
  stage: ElectionStage;
  blockers: StageBlocker[];
}

const STAGE_ACTIONS: Record<ElectionStage, string> = {
  nomination: 'election.nominations_opened',
  accreditation: 'election.accreditation_opened',
  open: 'election.voting_opened',
};

/** Moves an election to a later stage once its checks pass, and records who or what moved it. */
export class ElectionStageMover {
  constructor(
    private readonly elections: ElectionRepository,
    private readonly checks: StageChecks,
    private readonly audit: AuditTrail,
    private readonly clock: Clock,
  ) {}

  /** A null `actorId` means the schedule moved it. Opening voting early moves the opening time to now. */
  async move(election: Election, stage: ElectionStage, actorId: string | null): Promise<Election> {
    if (!this.checks.ahead(election.status).includes(stage)) {
      throw new InvalidInputError('This election is already at or past that stage.');
    }

    const blockers = await this.checks.blockers(election, stage);
    if (blockers.length > 0) {
      throw new InvalidInputError(blockers.map((blocker) => blocker.message).join(' '));
    }

    const moved: Election = {
      ...election,
      status: stage,
      opensAt: stage === 'open' ? this.openingTime(election) : election.opensAt,
    };
    if (!(await this.elections.moveStage(moved, election.status))) {
      throw new ConflictError('The election just changed. Reload the page and try again.');
    }

    await this.audit.record({
      actorId,
      workspaceId: election.workspaceId,
      action: STAGE_ACTIONS[stage],
      targetType: 'election',
      targetId: election.id,
      payload: {
        by: actorId ? 'manager' : 'schedule',
        from: election.status,
        ...(stage === 'open' ? { planned_for: election.opensAt, opened_at: this.clock.now().toISOString() } : {}),
      },
    });

    return moved;
  }

  private openingTime(election: Election): string {
    const now = this.clock.now();

    return election.opensAt && new Date(election.opensAt) <= now ? election.opensAt : now.toISOString();
  }
}

/** Managers see what each later stage still needs, and open the ones that are ready. */
export class MoveElectionStage {
  constructor(
    private readonly finder: ElectionFinder,
    private readonly checks: StageChecks,
    private readonly mover: ElectionStageMover,
  ) {}

  async ahead(user: User, electionId: string): Promise<StageAhead[]> {
    const election = await this.finder.find(user, electionId, 'open_close_election');

    return Promise.all(
      this.checks
        .ahead(election.status)
        .map(async (stage) => ({ stage, blockers: await this.checks.blockers(election, stage) })),
    );
  }

  async execute(user: User, electionId: string, stage: ElectionStage): Promise<Election> {
    const election = await this.finder.find(user, electionId, 'open_close_election');

    return this.mover.move(election, stage, user.id);
  }
}
