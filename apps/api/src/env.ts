import type { Authenticated, ImportQueueMessage } from '@ballot/app';
import type { Services } from './services';

export interface Bindings {
  ENVIRONMENT: string;
  APP_URL: string;
  SESSION_TTL_HOURS: string;
  SIGN_IN_LINK_TTL_MINUTES: string;
  SIGN_IN_LINKS_PER_HOUR: string;
  DB: D1Database;
  FILES: R2Bucket;
  IMPORTS: Queue<ImportQueueMessage>;
  NOTIFICATIONS: Queue;
  BALLOT_BOX: DurableObjectNamespace;
}

export interface AppEnv {
  Bindings: Bindings;
  Variables: {
    services: Services;
    auth: Authenticated;
  };
}
