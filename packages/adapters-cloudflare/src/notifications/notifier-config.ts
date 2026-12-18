import type { Notifier } from '@ballot/app';
import { AfricasTalkingSmsDriver } from './africas-talking-sms-driver';
import { DeliveringNotifier } from './delivering-notifier';
import type { EmailDriver, SmsDriver } from './drivers';
import { KudismsSmsDriver } from './kudisms-sms-driver';
import { LogEmailDriver, LogSmsDriver } from './log-drivers';
import { type QueuedMessage, QueuedNotifier } from './queued-notifier';
import { ResendEmailDriver } from './resend-email-driver';

export interface NotifierSettings {
  emailDriver: string;
  smsDriver: string;
  mode: string;
  emailApiKey?: string | undefined;
  emailFrom?: string | undefined;
  smsApiKey?: string | undefined;
  smsSenderId?: string | undefined;
  africasTalkingUsername?: string | undefined;
  /** Log drivers print message content, such as codes and links, only when this is set. */
  revealInLogs: boolean;
}

/** Builds the notifier from Worker configuration: which drivers, and whether to send now or through the queue. */
export class NotifierConfig {
  constructor(private readonly settings: NotifierSettings) {}

  /** The notifier use cases call. */
  forRequests(queue: Queue<QueuedMessage>): Notifier {
    return this.settings.mode === 'queue' ? new QueuedNotifier(queue) : this.delivering();
  }

  /** The notifier that talks to providers, used inline or by the queue consumer. */
  delivering(): Notifier {
    return new DeliveringNotifier(this.emailDriver(), this.smsDriver());
  }

  private emailDriver(): EmailDriver {
    const { emailDriver, emailApiKey, emailFrom, revealInLogs } = this.settings;

    switch (emailDriver) {
      case 'resend':
        return new ResendEmailDriver(required(emailApiKey, 'EMAIL_API_KEY'), required(emailFrom, 'EMAIL_FROM'));
      case 'log':
        return new LogEmailDriver(revealInLogs);
      default:
        throw new Error(`Unknown EMAIL_DRIVER "${emailDriver}". Use log or resend.`);
    }
  }

  private smsDriver(): SmsDriver {
    const { smsDriver, smsApiKey, smsSenderId, africasTalkingUsername, revealInLogs } = this.settings;

    switch (smsDriver) {
      case 'kudisms':
        return new KudismsSmsDriver(required(smsApiKey, 'SMS_API_KEY'), required(smsSenderId, 'SMS_SENDER_ID'));
      case 'africastalking':
        return new AfricasTalkingSmsDriver(
          required(smsApiKey, 'SMS_API_KEY'),
          required(africasTalkingUsername, 'AFRICASTALKING_USERNAME'),
          smsSenderId ?? '',
        );
      case 'log':
        return new LogSmsDriver(revealInLogs);
      default:
        throw new Error(`Unknown SMS_DRIVER "${smsDriver}". Use log, kudisms or africastalking.`);
    }
  }
}

function required(value: string | undefined, name: string): string {
  if (!value) {
    throw new Error(`${name} must be set for the configured notification driver.`);
  }

  return value;
}
