import type { Clock } from '../shared/ports';
import type { OtpChallengeRepository, VoterPassRepository } from './ports';

/** Removes expired one-time codes and voter passes in bounded batches. Run on a schedule. */
export class PurgeExpiredVoterSecrets {
  static readonly BATCH_SIZE = 500;
  static readonly MAX_BATCHES = 20;

  constructor(
    private readonly challenges: OtpChallengeRepository,
    private readonly passes: VoterPassRepository,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<{ challenges: number; passes: number }> {
    const before = this.clock.now().toISOString();

    return {
      challenges: await this.drain((limit) => this.challenges.deleteExpired(before, limit)),
      passes: await this.drain((limit) => this.passes.deleteExpired(before, limit)),
    };
  }

  private async drain(deleteBatch: (limit: number) => Promise<number>): Promise<number> {
    let total = 0;

    for (let batch = 0; batch < PurgeExpiredVoterSecrets.MAX_BATCHES; batch++) {
      const deleted = await deleteBatch(PurgeExpiredVoterSecrets.BATCH_SIZE);
      total += deleted;
      if (deleted < PurgeExpiredVoterSecrets.BATCH_SIZE) {
        break;
      }
    }

    return total;
  }
}
