import type { StorageCleaner } from '@ballot/app';
import type { BallotBox } from '../ballot-box/ballot-box';

type Cleanup = { kind: 'ballot_box' | 'files'; target: string };

/** Empties ballot box Durable Objects and deletes R2 files by key prefix. */
export class CloudflareStorageCleaner implements StorageCleaner {
  constructor(
    private readonly db: D1Database,
    private readonly bucket: R2Bucket,
    private readonly boxes: DurableObjectNamespace<BallotBox>,
  ) {}

  async drain(limit: number): Promise<number> {
    const { results } = await this.db
      .prepare('SELECT kind, target FROM storage_cleanups ORDER BY kind, target LIMIT ?')
      .bind(limit)
      .all<Cleanup>();

    for (const { kind, target } of results) {
      await (kind === 'ballot_box' ? this.emptyBox(target) : this.deletePrefix(target));
      await this.db.prepare('DELETE FROM storage_cleanups WHERE kind = ? AND target = ?').bind(kind, target).run();
    }

    return results.length;
  }

  async emptyBallotBox(electionId: string): Promise<void> {
    await this.emptyBox(electionId);
    await this.deletePrefix(`elections/${electionId}/`);
  }

  private async emptyBox(electionId: string): Promise<void> {
    await this.boxes.get(this.boxes.idFromName(electionId)).empty();
  }

  private async deletePrefix(prefix: string): Promise<void> {
    let truncated = true;

    while (truncated) {
      const listed = await this.bucket.list({ prefix });
      if (listed.objects.length > 0) {
        await this.bucket.delete(listed.objects.map((object) => object.key));
      }
      truncated = listed.truncated;
    }
  }
}
