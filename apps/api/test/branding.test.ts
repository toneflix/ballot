import { describe, expect, it } from 'vitest';
import { api, signIn } from './helpers';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

interface Branding {
  color_scheme: string;
  palette: { accent: string; strong: string };
  logo_path: string | null;
}

function upload(token: string, body: BodyInit, type: string) {
  return api('/workspaces/ochs2010-alumni/branding/logo', {
    method: 'PUT',
    token,
    body,
    headers: { 'Content-Type': type },
  });
}

describe('workspace branding', () => {
  it('serves the default scheme to members before anything is set', async () => {
    expect((await api('/workspaces/ochs2010-alumni/branding')).status).toBe(401);

    const response = await api('/workspaces/ochs2010-alumni/branding', { token: await signIn('owner@ochs2010.test') });
    expect(response.status).toBe(200);

    const branding = (await response.json()) as Branding;
    expect(branding.color_scheme).toBe('graphite');
    expect(branding.logo_path).toBeNull();
  });

  it('lets owners pick a scheme and refuses warning colours', async () => {
    const token = await signIn('owner@ochs2010.test');
    const set = (color_scheme: string) =>
      api('/workspaces/ochs2010-alumni/branding/color-scheme', {
        method: 'PUT',
        token,
        body: JSON.stringify({ color_scheme }),
      });

    const ocean = (await (await set('ocean')).json()) as Branding;
    expect(ocean.palette.accent).toBe('#1f6feb');

    expect((await set('#e11d48')).status).toBe(422);

    const registrar = await signIn('registrar@ochs2010.test');
    const denied = await api('/workspaces/ochs2010-alumni/branding/color-scheme', {
      method: 'PUT',
      token: registrar,
      body: JSON.stringify({ color_scheme: 'royal' }),
    });
    expect(denied.status).toBe(403);
  });

  it('stores a logo, serves it sandboxed, and replaces or removes it', async () => {
    const token = await signIn('owner@ochs2010.test');

    expect((await upload(token, new Uint8Array([1, 2, 3]), 'image/png')).status).toBe(422);
    expect((await upload(token, '<svg><script>alert(1)</script></svg>', 'image/svg+xml')).status).toBe(422);

    const first = (await (await upload(token, PNG, 'image/png')).json()) as Branding;
    expect(first.logo_path).toMatch(/^\/public\/workspaces\/.+\/logo\/.+$/);

    const image = await api(first.logo_path ?? '');
    expect(image.status).toBe(200);
    expect(image.headers.get('Content-Type')).toBe('image/png');
    expect(image.headers.get('Content-Security-Policy')).toContain('sandbox');

    const second = (await (
      await upload(token, '<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/svg+xml')
    ).json()) as Branding;
    expect(second.logo_path).not.toBe(first.logo_path);
    expect((await api(first.logo_path ?? '')).status).toBe(404);

    const removed = await api('/workspaces/ochs2010-alumni/branding/logo', { method: 'DELETE', token });
    expect(((await removed.json()) as Branding).logo_path).toBeNull();
    expect((await api(second.logo_path ?? '')).status).toBe(404);
  });
});
