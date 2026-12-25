import type { StorageCleaner } from './ports';

/** Deletes queued ballot boxes and files in bounded batches. Runs on a schedule. */
export class CleanStorage {
  private static readonly BATCH = 50;
  private static readonly MAX_BATCHES = 10;

  constructor(private readonly cleaner: StorageCleaner) {}

  async execute(): Promise<number> {
    let cleaned = 0;

    for (let batch = 0; batch < CleanStorage.MAX_BATCHES; batch++) {
      const count = await this.cleaner.drain(CleanStorage.BATCH);
      cleaned += count;
      if (count < CleanStorage.BATCH) {
        break;
      }
    }

    return cleaned;
  }
}
