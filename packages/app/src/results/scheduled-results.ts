import type { ElectionCloser } from './close-election';
import type { BallotLedger } from './ledger';
import type { ElectionResultsRepository } from './results-election';

/** Work the results track runs on a timer, in bounded batches. One failing election never stops the rest. */
export class ScheduledResults {
  static readonly BATCH = 50;
  /** How long a final commitment that failed waits before the timer tries it again. */
  static readonly RETRY_AFTER_MS = 60 * 60 * 1000;

  constructor(
    private readonly elections: ElectionResultsRepository,
    private readonly ledger: BallotLedger,
    private readonly closer: ElectionCloser,
  ) {}

  /** Closes elections whose time is up and retries final commitments that did not finish. */
  async closeDue(now: Date): Promise<number> {
    const retryBefore = new Date(now.getTime() - ScheduledResults.RETRY_AFTER_MS).toISOString();
    const due = await this.elections.dueForClosing(now.toISOString(), retryBefore, ScheduledResults.BATCH);
    let closed = 0;

    for (const electionId of due) {
      try {
        await this.closer.close(electionId, null);
        closed++;
      } catch (error) {
        console.error(`Closing election ${electionId} failed:`, error);
      }
    }

    return closed;
  }

  /** Signs an interim commitment for every open election that received ballots since its last one. */
  async commitOpen(): Promise<number> {
    let cursor: string | null = null;
    let signed = 0;

    do {
      const batch = await this.elections.openElections(cursor, ScheduledResults.BATCH);

      for (const { id, visibility } of batch) {
        try {
          const outcome = await this.ledger.commit(id, false, visibility === 'live');
          signed += outcome.status === 'signed' ? 1 : 0;
        } catch (error) {
          console.error(`Interim commitment for election ${id} failed:`, error);
        }
      }

      cursor = batch.length === ScheduledResults.BATCH ? (batch.at(-1)?.id ?? null) : null;
    } while (cursor);

    return signed;
  }
}
