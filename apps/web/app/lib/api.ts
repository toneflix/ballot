import { type ApiClient, createApiClient } from '@ballot/api-client';
import { data, redirect } from 'react-router';
import { signInReturn } from './sign-in-return';

/** The API is same-origin at /api unless the deployment points VITE_API_URL elsewhere on the same site. */
export const API_BASE = import.meta.env.VITE_API_URL || '/api';

/** An absolute API path for plain links and images, such as photos and CSV downloads. */
export const apiUrl = (path: string) => `${API_BASE}${path}`;

export const api: ApiClient = createApiClient({ baseUrl: API_BASE, credentials: 'include' });

/** Reads the message from an API error body, or falls back to a generic one. */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Try again in a moment.'): string {
  const message = (error as { error?: { message?: unknown } } | undefined)?.error?.message;

  return typeof message === 'string' && message.length > 0 ? message : fallback;
}

/**
 * Unwraps an API result for a public or voter page: a missing resource becomes the route's 404,
 * anything else unexpected becomes an error page.
 */
export function expectPublic<T>(result: { data?: T; response: Response }): T {
  const { status } = result.response;
  if (status === 404) {
    throw data('Not found', { status: 404 });
  }
  if (result.data === undefined) {
    throw data('The API returned an error', { status });
  }

  return result.data;
}

/** Unwraps an API result for a management page: no session sends the user to sign in and back to this page. */
export function expectData<T>(result: { data?: T; response: Response }): T {
  if (result.response.status === 401) {
    throw redirect(signInReturn.signInPath(signInReturn.currentPage()));
  }

  return expectPublic(result);
}
