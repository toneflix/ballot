import { NotFoundError } from '../shared/errors';
import type { ElectionRepository } from '../shared/ports';
import type { ElectionStageMover } from './move-election-stage';
import type { StageChecks } from './stage-checks';

/** Opens voting at the planned time for elections that have left draft and pass their checks. */
export class ScheduledOpening {
  static readonly BATCH = 50;

  constructor(
    private readonly elections: ElectionRepository,
    private readonly checks: StageChecks,
    private readonly mover: ElectionStageMover,
  ) {}

  /** Elections that are not ready stay as they are and are looked at again on the next run. */
  async openDue(now: Date): Promise<number> {
    let cursor: string | null = null;
    let opened = 0;

    do {
      const batch = await this.elections.dueForOpening(now.toISOString(), cursor, ScheduledOpening.BATCH);

      for (const electionId of batch) {
        try {
          opened += (await this.open(electionId)) ? 1 : 0;
        } catch (error) {
          console.error(`Opening election ${electionId} failed:`, error);
        }
      }

      cursor = batch.length === ScheduledOpening.BATCH ? (batch.at(-1) ?? null) : null;
    } while (cursor);

    return opened;
  }

  private async open(electionId: string): Promise<boolean> {
    const election = await this.elections.findById(electionId);
    if (!election) {
      throw new NotFoundError('Election not found.');
    }
    if ((await this.checks.blockers(election, 'open')).length > 0) {
      return false;
    }

    await this.mover.move(election, 'open', null);

    return true;
  }
}
