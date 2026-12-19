import type { ImportQueue, ImportQueueMessage } from '@ballot/app';

export class CloudflareImportQueue implements ImportQueue {
  constructor(private readonly queue: Queue<ImportQueueMessage>) {}

  async send(message: ImportQueueMessage, delaySeconds?: number): Promise<void> {
    await this.queue.send(message, delaySeconds === undefined ? undefined : { delaySeconds });
  }
}
