import type { Email, EmailDriver, Sms, SmsDriver } from './drivers';

/**
 * Writes messages to the Worker log instead of sending them. Messages carry codes and sign-in links,
 * so their content is logged only when `reveal` is set (local development and tests).
 */
export class LogEmailDriver implements EmailDriver {
  constructor(private readonly reveal: boolean) {}

  async send(email: Email): Promise<void> {
    if (!this.reveal) {
      console.warn(`[notifier] no email provider configured; email to ${email.to} was not sent`);

      return;
    }

    console.log(`[notifier] ${email.summary}`);
  }
}

export class LogSmsDriver implements SmsDriver {
  constructor(private readonly reveal: boolean) {}

  async send(sms: Sms): Promise<void> {
    if (!this.reveal) {
      console.warn(`[notifier] no SMS provider configured; SMS to ${sms.to} was not sent`);

      return;
    }

    console.log(`[notifier] ${sms.summary}`);
  }
}
