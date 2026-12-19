import { createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import worker from '../src/index';
import { api, requestLinkToken, signIn } from './helpers';

describe('admin sign-in', () => {
  it('signs in with a one-time link and signs out', async () => {
    const token = await signIn('admin@ballot.test');

    const me = await api('/me', { token });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ user: { email: 'admin@ballot.test', sample: true } });

    expect((await api('/auth/sessions/current', { method: 'DELETE', token })).status).toBe(204);
    expect((await api('/me', { token })).status).toBe(401);
  });

  it('accepts each link once', async () => {
    const linkToken = await requestLinkToken('owner@ochs2010.test');
    const body = JSON.stringify({ token: linkToken });

    expect((await api('/auth/sessions', { method: 'POST', body })).status).toBe(201);
    expect((await api('/auth/sessions', { method: 'POST', body })).status).toBe(401);
  });

  it('answers the same for unknown addresses and sends nothing', async () => {
    expect(await requestLinkToken('nobody@example.com')).toBeNull();
  });

  it('stops sending links past the hourly limit', async () => {
    const email = 'support@ballot.test';
    const tokens = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      tokens.push(await requestLinkToken(email));
    }

    expect(tokens.slice(0, 3).every(Boolean)).toBe(true);
    expect(tokens[3]).toBeNull();
  });

  it('rejects a malformed email', async () => {
    const response = await api('/auth/sign-in-links', { method: 'POST', body: JSON.stringify({ email: 'nope' }) });

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: 'invalid' } });
  });

  it('accepts the session cookie and serves under /api too', async () => {
    const token = await signIn('admin@ballot.test');
    const response = await api('/api/me', { headers: { Cookie: `ballot_session=${token}` } });

    expect(response.status).toBe(200);
  });

  it('allows credentialed requests only from the app origin', async () => {
    const allowed = await api('/health', { headers: { Origin: 'http://app.test' } });
    const other = await api('/health', { headers: { Origin: 'https://evil.test' } });

    expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe('http://app.test');
    expect(allowed.headers.get('Access-Control-Allow-Credentials')).toBe('true');
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('purges expired sessions and links on schedule', async () => {
    await env.DB.prepare(
      "INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES ('old', ?, 'old-hash', '2000-01-01', '2000-01-01')",
    )
      .bind((await env.DB.prepare('SELECT id FROM users LIMIT 1').first<{ id: string }>())?.id)
      .run();

    await worker.scheduled(createScheduledController({ cron: '17 3 * * *' }), env);

    expect(await env.DB.prepare("SELECT id FROM sessions WHERE id = 'old'").first()).toBeNull();
  });

  it('requires a session for protected routes', async () => {
    expect((await api('/me')).status).toBe(401);
    expect((await api('/workspaces', { token: 'not-a-session' })).status).toBe(401);
  });
});
