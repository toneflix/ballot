import { describe, expect, it } from 'vitest';
import { SAMPLE_ELECTIONS, SAMPLE_WORKSPACES } from '../scripts/sample-data';
import { api, signIn } from './helpers';

interface Page<T> {
  items: T[];
  next_cursor: string | null;
}

async function getJson<T>(path: string, token: string): Promise<T> {
  const response = await api(path, { token });
  expect(response.status).toBe(200);

  return (await response.json()) as T;
}

describe('workspace access', () => {
  it('shows every workspace to a super admin, one page at a time', async () => {
    const token = await signIn('admin@ballot.test');

    const first = await getJson<Page<{ slug: string }>>('/workspaces?limit=1', token);
    expect(first.items).toHaveLength(1);
    expect(first.next_cursor).not.toBeNull();

    const second = await getJson<Page<{ slug: string }>>(`/workspaces?limit=1&cursor=${first.next_cursor}`, token);
    expect(second.items.map((w) => w.slug)).not.toEqual(first.items.map((w) => w.slug));
    expect(second.next_cursor).toBeNull();

    const elections = await getJson<Page<unknown>>('/workspaces/ochs2010-alumni/elections', token);
    expect(elections.items).toHaveLength(2);
  });

  it('shows owners only their workspace, with management permissions', async () => {
    const token = await signIn('owner@ochs2010.test');

    const list = await getJson<Page<{ slug: string }>>('/workspaces', token);
    expect(list.items.map((w) => w.slug)).toEqual(['ochs2010-alumni']);

    const view = await getJson<{ permissions: string[] }>('/workspaces/ochs2010-alumni', token);
    expect(view.permissions).toContain('assign_workspace_roles');
    expect(view.permissions).toContain('create_election');

    expect((await api('/workspaces/demo', { token })).status).toBe(404);
  });

  it('lets an umpire see the workspace profile and only their election', async () => {
    const token = await signIn('umpire1@ochs2010.test');

    const view = await getJson<{ permissions: string[] }>('/workspaces/ochs2010-alumni', token);
    expect(view.permissions).toEqual(['view_workspace_profile']);

    const elections = await getJson<Page<{ id: string }>>('/workspaces/ochs2010-alumni/elections', token);
    expect(elections.items.map((e) => e.id)).toEqual([SAMPLE_ELECTIONS.exco]);
  });

  it('lists every election in the workspace for an admin', async () => {
    const token = await signIn('admin@ochs2010.test');

    const elections = await getJson<Page<{ title: string }>>('/workspaces/ochs2010-alumni/elections', token);
    expect(elections.items.map((e) => e.title).sort()).toEqual(['2026 exco election', 'Test election']);
  });

  it('lists the roles a user holds with their scope names', async () => {
    const token = await signIn('manager@ochs2010.test');

    const roles = await getJson<Page<{ role: string; scope_name: string }>>('/me/roles', token);
    expect(roles.items).toEqual([
      expect.objectContaining({ role: 'election_manager', scope_name: '2026 exco election' }),
    ]);

    const elsewhere = await getJson<Page<unknown>>(`/me/roles?workspace=${SAMPLE_WORKSPACES.demo}`, token);
    expect(elsewhere.items).toEqual([]);
  });
});
