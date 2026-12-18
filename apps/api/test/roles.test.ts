import { describe, expect, it } from 'vitest';
import { SAMPLE_ELECTIONS } from '../scripts/sample-data';
import { call, signIn } from './helpers';

interface Assignment {
  id: string;
  role: string;
  user: { email: string };
}

describe('role assignments', () => {
  it('lets an owner assign and remove a workspace role, creating the account', async () => {
    const owner = await signIn('owner@ochs2010.test');

    const granted = await call<{ id: string }>('/workspaces/ochs2010-alumni/roles', owner, {
      method: 'POST',
      body: { email: 'New.Registrar@ochs2010.test', name: 'New Registrar', role: 'registrar' },
    });
    expect(granted.status).toBe(201);

    const again = await call('/workspaces/ochs2010-alumni/roles', owner, {
      method: 'POST',
      body: { email: 'new.registrar@ochs2010.test', role: 'registrar' },
    });
    expect(again.status).toBe(409);

    const list = await call<{ items: Assignment[] }>('/workspaces/ochs2010-alumni/roles?limit=100', owner);
    expect(list.body.items.map((item) => item.user.email)).toContain('new.registrar@ochs2010.test');

    expect((await call(`/roles/${granted.body.id}`, owner, { method: 'DELETE' })).status).toBe(204);
  });

  it('stops admins from assigning owners and needs a name for new people', async () => {
    const admin = await signIn('admin@ochs2010.test');

    const owner = await call('/workspaces/ochs2010-alumni/roles', admin, {
      method: 'POST',
      body: { email: 'someone@ochs2010.test', name: 'Someone', role: 'owner' },
    });
    expect(owner.status).toBe(403);

    const nameless = await call('/workspaces/ochs2010-alumni/roles', admin, {
      method: 'POST',
      body: { email: 'nameless@ochs2010.test', role: 'umpire', election_id: SAMPLE_ELECTIONS.exco },
    });
    expect(nameless.status).toBe(422);
  });

  it('keeps the last owner', async () => {
    const owner = await signIn('owner@ochs2010.test');
    const list = await call<{ items: Assignment[] }>('/workspaces/ochs2010-alumni/roles?limit=100', owner);
    const own = list.body.items.find((item) => item.role === 'owner');

    expect((await call(`/roles/${own?.id}`, owner, { method: 'DELETE' })).status).toBe(422);
  });

  it('lists an election’s roles to its officials', async () => {
    const umpire = await signIn('umpire1@ochs2010.test');
    const list = await call<{ items: Assignment[] }>(`/elections/${SAMPLE_ELECTIONS.exco}/roles`, umpire);

    expect(list.body.items.filter((item) => item.role === 'umpire')).toHaveLength(2);
  });

  it('lets a super admin create a workspace, and nobody else', async () => {
    const admin = await signIn('admin@ballot.test');
    const me = await call<{ permissions: string[] }>('/me', admin);
    expect(me.body.permissions).toContain('create_workspace');

    const body = { slug: 'lagos-alumni', name: 'Lagos Alumni', country: 'ng', phone_region: 'ng' };
    const created = await call<{ workspace: { country: string } }>('/workspaces', admin, { method: 'POST', body });
    expect(created.status).toBe(201);
    expect(created.body.workspace.country).toBe('NG');
    expect((await call('/workspaces', admin, { method: 'POST', body })).status).toBe(409);

    const owner = await signIn('owner@ochs2010.test');
    expect((await call('/workspaces', owner, { method: 'POST', body: { ...body, slug: 'other' } })).status).toBe(403);

    const renamed = await call('/workspaces/ochs2010-alumni', owner, {
      method: 'PATCH',
      body: { name: 'OCHS 2010 Alumni', country: 'NG', phone_region: 'NG' },
    });
    expect(renamed.status).toBe(200);
  });
});
