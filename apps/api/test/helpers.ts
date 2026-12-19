import { exports } from 'cloudflare:workers';
import { expect, vi } from 'vitest';

export function api(path: string, init: RequestInit & { token?: string } = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.token) {
    headers.set('Authorization', `Bearer ${init.token}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  return exports.default.fetch(new Request(`http://api.test${path}`, { ...init, headers }));
}

/** Requests a sign-in link and returns the token the log notifier printed. */
export async function requestLinkToken(email: string): Promise<string | null> {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});

  try {
    const response = await api('/auth/sign-in-links', { method: 'POST', body: JSON.stringify({ email }) });
    expect(response.status).toBe(202);

    const line = log.mock.calls.map((call) => String(call[0])).find((text) => text.includes(email));

    return line ? new URL(line.slice(line.indexOf('http'))).searchParams.get('token') : null;
  } finally {
    log.mockRestore();
  }
}

export async function signIn(email: string): Promise<string> {
  const linkToken = await requestLinkToken(email);
  expect(linkToken).toBeTruthy();

  const response = await api('/auth/sessions', { method: 'POST', body: JSON.stringify({ token: linkToken }) });
  expect(response.status).toBe(201);

  const cookie = response.headers.get('Set-Cookie') ?? '';
  expect(cookie).toMatch(/HttpOnly/i);

  return /ballot_session=([^;]+)/.exec(cookie)?.[1] ?? '';
}

/** Requests JSON with a session and returns the status and parsed body. */
export async function call<T = Record<string, unknown>>(
  path: string,
  token: string,
  init: Omit<RequestInit, 'body'> & { body?: unknown } = {},
): Promise<{ status: number; body: T }> {
  const response = await api(path, {
    ...init,
    token,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  } as RequestInit & { token: string });
  const text = await response.text();

  return { status: response.status, body: (text ? JSON.parse(text) : null) as T };
}
