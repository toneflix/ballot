import type { ImportQueueMessage } from '@ballot/app';
import { buildServices } from '../container';
import type { QueueHandler } from '../queues';

/** Wrangler's retry limit for the imports queue; on the last try a failing batch marks its job failed. */
const MAX_ATTEMPTS = 4;

/** Runs import batches from the imports queue, one message at a time. */
export const importsQueueHandler: QueueHandler = async (batch, env) => {
  const services = buildServices(env);

  for (const message of batch.messages) {
    try {
      await services.processImportBatch.execute(message.body as ImportQueueMessage, message.attempts >= MAX_ATTEMPTS);
      message.ack();
    } catch (error) {
      console.error(error);
      message.retry();
    }
  }
};
