import { type ApiClient, createApiClient } from '@ballot/api-client';
import { API_BASE } from './api';

/** A client for server loaders in SSR builds: the API's address is resolved against the page request. */
export function serverApi(request: Request): ApiClient {
  return createApiClient({ baseUrl: new URL(API_BASE, request.url).href.replace(/\/$/, '') });
}
