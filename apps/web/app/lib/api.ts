import { type ApiClient, createApiClient } from '@ballot/api-client';
import { data, redirect } from 'react-router';

/** The API is same-origin at /api unless the deployment points VITE_API_URL elsewhere on the same site. */
const API_BASE = import.meta.env.VITE_API_URL || '/api';

/** An absolute API path for plain links and images, such as photos and CSV downloads. */
export const apiUrl = (path: string) => `${API_BASE}${path}`;

export const api: ApiClient = createApiClient({ baseUrl: API_BASE, credentials: 'include' });

/**
 * Unwraps an API result for a loader: no session sends the user to `signedOut`, a missing
 * resource becomes the route's 404, anything else unexpected becomes an error page.
 */
export function expectData<T>(result: { data?: T; response: Response }, signedOut = '/sign-in?expired=1'): T {
  const { status } = result.response;
  if (status === 401) {
    throw redirect(signedOut);
  }
  if (status === 404) {
    throw data('Not found', { status: 404 });
  }
  if (result.data === undefined) {
    throw data('The API returned an error', { status });
  }

  return result.data;
}
