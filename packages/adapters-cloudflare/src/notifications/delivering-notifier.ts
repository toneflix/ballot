import type { AccessCodeMessage, NominationNoticeMessage, Notifier, SignInLinkMessage } from '@ballot/app';
import type { EmailDriver, SmsDriver } from './drivers';
import { MessageTemplates } from './message-templates';

/** Renders each message and hands it to the email or SMS driver for its channel. */
export class DeliveringNotifier implements Notifier {
  constructor(
    private readonly email: EmailDriver,
    private readonly sms: SmsDriver,
  ) {}

  sendSignInLink(message: SignInLinkMessage): Promise<void> {
    return this.email.send(MessageTemplates.signInLink(message));
  }

  sendAccessCode(message: AccessCodeMessage): Promise<void> {
    return message.channel === 'email'
      ? this.email.send(MessageTemplates.accessCodeEmail(message))
      : this.sms.send(MessageTemplates.accessCodeSms(message));
  }

  sendNominationNotice(message: NominationNoticeMessage): Promise<void> {
    return message.channel === 'email'
      ? this.email.send(MessageTemplates.nominationEmail(message))
      : this.sms.send(MessageTemplates.nominationSms(message));
  }
}
