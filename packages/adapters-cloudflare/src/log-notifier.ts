import type { Notifier, SignInLinkMessage } from '@ballot/app';

/**
 * Writes messages to the Worker log instead of sending them, until real providers are wired in.
 * Links carry sign-in tokens, so they are logged in full only when `revealLinks` is set (local development).
 */
export class LogNotifier implements Notifier {
  constructor(private readonly revealLinks: boolean) {}

  async sendSignInLink(message: SignInLinkMessage): Promise<void> {
    if (!this.revealLinks) {
      console.warn(`[notifier] no email provider configured; sign-in link for ${message.to} was not sent`);

      return;
    }

    console.log(`[notifier] sign-in link for ${message.to}: ${message.url}`);
  }
}
