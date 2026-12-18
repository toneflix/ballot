import type { Bindings } from './env';
import { importsQueueHandler } from './routes/registry-queue';

/** Handles one queue's batch. Feature tracks register theirs in `queueHandlers`. */
export type QueueHandler = (batch: MessageBatch, env: Bindings) => Promise<void>;

export const queueHandlers: Record<string, QueueHandler> = {
  'ballot-imports': importsQueueHandler,
};

/** Routes a batch to its queue's handler. Batches with no handler are retried, so nothing is lost. */
export async function dispatchQueue(batch: MessageBatch, env: Bindings): Promise<void> {
  const handler = queueHandlers[batch.queue];
  if (!handler) {
    console.warn(`No handler for queue ${batch.queue}; retrying ${batch.messages.length} messages.`);
    batch.retryAll();

    return;
  }

  await handler(batch, env);
}
