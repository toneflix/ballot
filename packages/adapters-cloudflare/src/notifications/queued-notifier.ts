import type { AccessCodeMessage, NominationNoticeMessage, Notifier, SignInLinkMessage } from '@ballot/app';

export type QueuedMessage =
  | { kind: 'sign_in_link'; message: SignInLinkMessage }
  | { kind: 'access_code'; message: AccessCodeMessage }
  | { kind: 'nomination_notice'; message: NominationNoticeMessage };

/** Puts messages on the notifications queue, so a provider outage is retried instead of failing the request. */
export class QueuedNotifier implements Notifier {
  constructor(private readonly queue: Queue<QueuedMessage>) {}

  sendSignInLink(message: SignInLinkMessage): Promise<void> {
    return this.enqueue({ kind: 'sign_in_link', message });
  }

  sendAccessCode(message: AccessCodeMessage): Promise<void> {
    return this.enqueue({ kind: 'access_code', message });
  }

  sendNominationNotice(message: NominationNoticeMessage): Promise<void> {
    return this.enqueue({ kind: 'nomination_notice', message });
  }

  private async enqueue(message: QueuedMessage): Promise<void> {
    await this.queue.send(message, { contentType: 'json' });
  }

  /** Delivers a batch from the queue, retrying each message that fails on its own. Expired codes are dropped. */
  static async deliver(batch: MessageBatch<QueuedMessage>, notifier: Notifier): Promise<void> {
    for (const item of batch.messages) {
      if (item.body.kind === 'access_code' && new Date(item.body.message.expiresAt) <= new Date()) {
        item.ack();
        continue;
      }

      try {
        await QueuedNotifier.dispatch(item.body, notifier);
        item.ack();
      } catch (error) {
        console.error(`[notifier] ${item.body.kind} delivery failed:`, error instanceof Error ? error.message : error);
        item.retry();
      }
    }
  }

  private static dispatch(queued: QueuedMessage, notifier: Notifier): Promise<void> {
    switch (queued.kind) {
      case 'sign_in_link':
        return notifier.sendSignInLink(queued.message);
      case 'access_code':
        return notifier.sendAccessCode(queued.message);
      case 'nomination_notice':
        return notifier.sendNominationNotice(queued.message);
    }
  }
}
