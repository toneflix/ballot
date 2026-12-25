import type { BallotBox, QueuedMessage } from '@ballot/adapters-cloudflare';
import type { Authenticated, ImportQueueMessage } from '@ballot/app';
import type { Services } from './services';

export interface Bindings {
  ENVIRONMENT: string;
  APP_URL: string;
  SESSION_TTL_HOURS: string;
  SIGN_IN_LINK_TTL_MINUTES: string;
  SIGN_IN_LINKS_PER_HOUR: string;
  RESULT_SIGNING_KEY: string;
  /** `1` lets super admins reset data. Off when unset. */
  RESETS_ENABLED?: string;
  EMAIL_DRIVER?: string;
  SMS_DRIVER?: string;
  NOTIFICATIONS_MODE: string;
  EMAIL_FROM?: string;
  SMS_SENDER_ID?: string;
  AFRICASTALKING_USERNAME?: string;
  EMAIL_API_KEY?: string;
  SMS_API_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  DB: D1Database;
  FILES: R2Bucket;
  IMPORTS: Queue<ImportQueueMessage>;
  NOTIFICATIONS: Queue<QueuedMessage>;
  BALLOT_BOX: DurableObjectNamespace<BallotBox>;
}

export interface AppEnv {
  Bindings: Bindings;
  Variables: {
    services: Services;
    auth: Authenticated;
    /** The election a public path names. */
    electionId: string;
  };
}
