import { NotifierConfig } from '@ballot/adapters-cloudflare';
import type { Bindings } from './env';

/** Local environments: logs may show codes and sign-in links, and the bot check may run without a key. */
export const LOCAL_ENVIRONMENTS = new Set(['development', 'test']);

/** The notification drivers and delivery mode the Worker is configured with. */
export function notifierConfig(env: Bindings): NotifierConfig {
  return new NotifierConfig({
    emailDriver: env.EMAIL_DRIVER || 'log',
    smsDriver: env.SMS_DRIVER || 'log',
    mode: env.NOTIFICATIONS_MODE || 'queue',
    emailApiKey: env.EMAIL_API_KEY,
    emailFrom: env.EMAIL_FROM,
    smsApiKey: env.SMS_API_KEY,
    smsSenderId: env.SMS_SENDER_ID,
    africasTalkingUsername: env.AFRICASTALKING_USERNAME,
    revealInLogs: LOCAL_ENVIRONMENTS.has(env.ENVIRONMENT),
  });
}
