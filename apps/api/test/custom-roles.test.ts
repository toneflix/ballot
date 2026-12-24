import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { SAMPLE_ELECTIONS, SAMPLE_WORKSPACES } from '../scripts/sample-data';
import { call, signIn } from './helpers';

interface CustomRole {
  id: string;
  name: string;
  workspace_id: string | null;
  permissions: string[];
}

interface Assignment {
  id: string;
  role: string | null;
  custom_role: { id: string; name: string } | null;
  permission: string | null;
  user: { email: string };
}

const WORKSPACE = '/workspaces/ochs2010-alumni';
const EXCO = `/elections/${SAMPLE_ELECTIONS.exco}`;

const sessions = new Map<string, string>();

/** One session per person, since sign-in links are limited per hour. */
const as = async (email: string) => {
  const token = sessions.get(email) ?? (await signIn(email));
  sessions.set(email, token);

  return token;
};

const permissionsOn = async (path: string, token: string) =>
  (await call<{ permissions: string[] }>(path, token)).body.permissions;

describe('custom roles', () => {
  it('gives holders exactly the role’s permissions, and follows edits', async () => {
    const owner = await as('owner@ochs2010.test');
    const created = await call<CustomRole>(`${WORKSPACE}/custom-roles`, owner, {
      method: 'POST',
      body: { name: 'Ballot editor', scope_type: 'election', permissions: ['edit_ballot'] },
    });
    expect(created.status).toBe(201);

    const grant = { email: 'editor@ochs2010.test', name: 'Editor', custom_role_id: created.body.id };
    expect((await call(`${WORKSPACE}/roles`, owner, { method: 'POST', body: grant })).status).toBe(422);
    const granted = await call<{ id: string }>(`${WORKSPACE}/roles`, owner, {
      method: 'POST',
      body: { ...grant, election_id: SAMPLE_ELECTIONS.exco },
    });
    expect(granted.status).toBe(201);

    const editor = await as('editor@ochs2010.test');
    expect(await permissionsOn(EXCO, editor)).toEqual(['view_election', 'edit_ballot']);
    expect((await call(`/elections/${SAMPLE_ELECTIONS.test}`, editor)).status).toBe(404);

    const updated = await call<CustomRole>(`/custom-roles/${created.body.id}`, owner, {
      method: 'PUT',
      body: { name: 'Ballot editor', permissions: ['run_nominations'] },
    });
    expect(updated.body.permissions).toEqual(['run_nominations']);
    expect(await permissionsOn(EXCO, editor)).toEqual(['view_election', 'run_nominations']);

    expect((await call(`/custom-roles/${created.body.id}`, owner, { method: 'DELETE' })).status).toBe(409);
    expect((await call(`/roles/${granted.body.id}`, owner, { method: 'DELETE' })).status).toBe(204);
    expect((await call(`/custom-roles/${created.body.id}`, owner, { method: 'DELETE' })).status).toBe(204);
  });

  it('keeps names unique and leaves a role untouched when a rename clashes', async () => {
    const owner = await as('owner@ochs2010.test');
    const create = (name: string) =>
      call<CustomRole>(`${WORKSPACE}/custom-roles`, owner, {
        method: 'POST',
        body: { name, scope_type: 'workspace', permissions: ['run_imports'] },
      });
    expect((await create('Importer')).status).toBe(201);
    expect((await create('Importer')).status).toBe(409);

    const other = await create('Importer two');
    const clash = await call(`/custom-roles/${other.body.id}`, owner, {
      method: 'PUT',
      body: { name: 'Importer', permissions: ['manage_registry'] },
    });
    expect(clash.status).toBe(409);

    const list = await call<{ items: CustomRole[] }>(`${WORKSPACE}/custom-roles`, owner);
    expect(list.body.items.find((role) => role.id === other.body.id)).toMatchObject({
      name: 'Importer two',
      permissions: ['run_imports'],
    });
  });

  it('stops people from building roles beyond their own access', async () => {
    const admin = await as('admin@ochs2010.test');
    const umpire = await as('umpire1@ochs2010.test');
    const create = (token: string, scope_type: string, permissions: string[]) =>
      call(`${WORKSPACE}/custom-roles`, token, { method: 'POST', body: { name: 'Sneaky', scope_type, permissions } });

    expect((await create(admin, 'workspace', ['manage_workspace'])).status).toBe(403);
    expect((await create(admin, 'workspace', ['view_participation'])).status).toBe(422);
    expect((await create(admin, 'system', ['create_workspace'])).status).toBe(422);
    expect((await create(umpire, 'election', ['view_election'])).status).toBe(403);
  });

  it('shares system-made roles with workspaces, which cannot change them', async () => {
    const superAdmin = await as('admin@ballot.test');
    const owner = await as('owner@ochs2010.test');
    const shared = await call<CustomRole>('/system/custom-roles', superAdmin, {
      method: 'POST',
      body: { name: 'Tally watcher', scope_type: 'election', permissions: ['watch_tallies'] },
    });
    expect(shared.status).toBe(201);

    const list = await call<{ items: CustomRole[] }>(`${WORKSPACE}/custom-roles`, owner);
    expect(list.body.items.map((role) => role.name)).toContain('Tally watcher');

    const change = { method: 'PUT', body: { name: 'Mine now', permissions: ['edit_ballot'] } };
    expect((await call(`/custom-roles/${shared.body.id}`, owner, change)).status).toBe(403);
    expect((await call('/system/custom-roles', owner)).status).toBe(403);
  });

  it('does not let one workspace assign another’s role', async () => {
    const superAdmin = await as('admin@ballot.test');
    const foreign = await call<CustomRole>('/workspaces/demo/custom-roles', superAdmin, {
      method: 'POST',
      body: { name: 'Demo only', scope_type: 'workspace', permissions: ['run_imports'] },
    });
    expect(foreign.status).toBe(201);

    const owner = await as('owner@ochs2010.test');
    const grant = await call(`${WORKSPACE}/roles`, owner, {
      method: 'POST',
      body: { email: 'registrar@ochs2010.test', custom_role_id: foreign.body.id },
    });
    expect(grant.status).toBe(422);
    expect((await call(`/custom-roles/${foreign.body.id}`, owner, { method: 'DELETE' })).status).toBe(404);
  });
});

describe('single permissions', () => {
  it('grants one permission across a workspace or on one election', async () => {
    const owner = await as('owner@ochs2010.test');
    const grant = (body: Record<string, unknown>) =>
      call<{ id: string }>(`${WORKSPACE}/roles`, owner, { method: 'POST', body });
    const person = { email: 'helper@ochs2010.test', name: 'Helper' };

    expect((await grant({ ...person, permission: 'run_imports' })).status).toBe(201);
    expect((await grant({ ...person, permission: 'run_imports' })).status).toBe(409);
    expect((await grant({ ...person, permission: 'watch_tallies', election_id: SAMPLE_ELECTIONS.exco })).status).toBe(
      201,
    );
    expect((await grant({ ...person, permission: 'view_participation' })).status).toBe(422);
    expect((await grant({ ...person, permission: 'run_imports', role: 'admin' })).status).toBe(422);
    expect((await grant(person)).status).toBe(422);

    const helper = await as('helper@ochs2010.test');
    expect(await permissionsOn(WORKSPACE, helper)).toEqual([
      'view_workspace_profile',
      'run_imports',
      'read_import_status',
    ]);
    expect(await permissionsOn(EXCO, helper)).toEqual(['view_election', 'watch_tallies']);

    const list = await call<{ items: Assignment[] }>(`${WORKSPACE}/roles?limit=100`, owner);
    const held = list.body.items.filter((item) => item.user.email === person.email);
    expect(held.map((item) => item.permission)).toEqual(['run_imports', 'watch_tallies']);
  });

  it('stops admins from granting what they could not assign', async () => {
    const admin = await as('admin@ochs2010.test');
    const grant = await call(`${WORKSPACE}/roles`, admin, {
      method: 'POST',
      body: { email: 'registrar@ochs2010.test', permission: 'manage_workspace' },
    });

    expect(grant.status).toBe(403);
  });

  it('counts anyone who can sign results as an umpire', async () => {
    const owner = await as('owner@ochs2010.test');
    const umpires = async () => (await call<{ counts: { umpires: number } }>(EXCO, owner)).body.counts.umpires;
    const before = await umpires();

    for (const email of ['signer@ochs2010.test', 'umpire1@ochs2010.test']) {
      const grant = await call(`${WORKSPACE}/roles`, owner, {
        method: 'POST',
        body: { email, name: 'Signer', permission: 'sign_result', election_id: SAMPLE_ELECTIONS.exco },
      });
      expect(grant.status).toBe(201);
    }

    expect(await umpires()).toBe(before + 1);
  });

  it('ignores stored permissions the domain no longer has', async () => {
    const owner = await as('owner@ochs2010.test');
    await env.DB.prepare(
      `INSERT INTO role_assignments (id, user_id, permission, scope_type, scope_id, created_at)
       SELECT 'retired', id, 'retired_permission', 'workspace', ?, '2026-12-24' FROM users WHERE email = ?`,
    )
      .bind(SAMPLE_WORKSPACES.ochs, 'owner@ochs2010.test')
      .run();

    expect(await permissionsOn(WORKSPACE, owner)).toContain('manage_workspace');
  });
});

describe('system access', () => {
  it('gives super admins full control of every workspace and election', async () => {
    const superAdmin = await as('admin@ballot.test');

    expect(await permissionsOn(WORKSPACE, superAdmin)).toEqual(
      expect.arrayContaining(['manage_workspace', 'manage_registry', 'create_election', 'assign_workspace_roles']),
    );
    const onElection = await permissionsOn(EXCO, superAdmin);
    expect(onElection).toEqual(expect.arrayContaining(['edit_ballot', 'open_close_election', 'edit_voter_list']));
    expect(onElection).not.toContain('view_participation');
    expect(onElection).not.toContain('sign_result');

    const election = await call(`${WORKSPACE}/elections`, superAdmin, {
      method: 'POST',
      body: { title: 'Made by the super admin' },
    });
    expect(election.status).toBe(201);
  });

  it('assigns and removes system roles, keeping the last super admin', async () => {
    const superAdmin = await as('admin@ballot.test');
    const list = await call<{ items: Assignment[] }>('/system/roles', superAdmin);
    const own = list.body.items.find((item) => item.role === 'super_admin');
    expect((await call(`/roles/${own?.id}`, superAdmin, { method: 'DELETE' })).status).toBe(422);

    const second = await call<{ id: string }>('/system/roles', superAdmin, {
      method: 'POST',
      body: { email: 'second@ballot.test', name: 'Second Admin', role: 'super_admin' },
    });
    expect(second.status).toBe(201);
    expect((await call(`/roles/${second.body.id}`, superAdmin, { method: 'DELETE' })).status).toBe(204);

    const owner = await as('owner@ochs2010.test');
    expect((await call('/system/roles', owner)).status).toBe(403);
    const escalation = await call('/system/roles', owner, {
      method: 'POST',
      body: { email: 'owner@ochs2010.test', role: 'super_admin' },
    });
    expect(escalation.status).toBe(403);
  });

  it('keeps role assigners from reaching super admin', async () => {
    const superAdmin = await as('admin@ballot.test');
    const grant = (token: string, body: Record<string, unknown>) =>
      call('/system/roles', token, { method: 'POST', body });
    const person = { email: 'desk@ballot.test', name: 'Desk' };
    expect((await grant(superAdmin, { ...person, permission: 'assign_system_roles' })).status).toBe(201);

    const desk = await as('desk@ballot.test');
    expect((await grant(desk, { ...person, role: 'super_admin' })).status).toBe(403);
    expect((await grant(desk, { ...person, permission: 'manage_workspace' })).status).toBe(403);
    expect((await grant(desk, { ...person, role: 'support' })).status).toBe(201);
  });
});
