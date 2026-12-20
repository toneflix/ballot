import createClient, { type Client } from 'openapi-fetch';
import type { components, paths } from './schema';

export type { components, paths };
export type Schemas = components['schemas'];
export type ApiClient = Client<paths>;

export interface ApiClientOptions {
  baseUrl: string;
  /** Bearer token for non-browser clients. Browsers use the HttpOnly session cookie instead. */
  sessionToken?: string | undefined;
  credentials?: RequestCredentials;
  fetch?: typeof fetch;
}

/** Typed client for the Toneflix Ballot API contract. The app talks to the backend only through this. */
export function createApiClient({ baseUrl, sessionToken, credentials, fetch }: ApiClientOptions): ApiClient {
  return createClient<paths>({
    baseUrl,
    headers: sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {},
    ...(credentials ? { credentials } : {}),
    ...(fetch ? { fetch } : {}),
  });
}
