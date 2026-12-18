import type { Clock, SessionRepository, SignInLinkRepository } from '../shared/ports';

/** Removes expired sessions and sign-in links in bounded batches. Run on a schedule. */
export class PurgeExpiredSignIns {
  static readonly BATCH_SIZE = 500;
  static readonly MAX_BATCHES = 20;

  constructor(
    private readonly sessions: SessionRepository,
    private readonly links: SignInLinkRepository,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<{ sessions: number; links: number }> {
    const before = this.clock.now().toISOString();

    return {
      sessions: await this.drain((limit) => this.sessions.deleteExpired(before, limit)),
      links: await this.drain((limit) => this.links.deleteExpired(before, limit)),
    };
  }

  private async drain(deleteBatch: (limit: number) => Promise<number>): Promise<number> {
    let total = 0;

    for (let batch = 0; batch < PurgeExpiredSignIns.MAX_BATCHES; batch++) {
      const deleted = await deleteBatch(PurgeExpiredSignIns.BATCH_SIZE);
      total += deleted;
      if (deleted < PurgeExpiredSignIns.BATCH_SIZE) {
        break;
      }
    }

    return total;
  }
}
