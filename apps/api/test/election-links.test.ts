import { ElectionSlug } from '@ballot/app';
import { describe, expect, it } from 'vitest';
import { SAMPLE_ELECTIONS, SAMPLE_WORKSPACES } from '../scripts/sample-data';
import { api, call, signIn } from './helpers';

const EXCO = { id: SAMPLE_ELECTIONS.exco, slug: '2026-exco-election' };

interface Created {
  election: { id: string; slug: string; title: string };
}

const create = async (token: string, title: string) =>
  (await call<Created>(`/workspaces/${SAMPLE_WORKSPACES.ochs}/elections`, token, { method: 'POST', body: { title } }))
    .body.election;

describe('election slugs', () => {
  it('come from the title', () => {
    expect(ElectionSlug.from('  2026 Exco Election! ')).toBe('2026-exco-election');
    expect(ElectionSlug.from('Élection générale')).toBe('election-generale');
    expect(ElectionSlug.from('选举')).toBe('election');
    expect(ElectionSlug.from(EXCO.id)).toBe('election');
    expect(ElectionSlug.from(`${'a'.repeat(59)} b`)).toBe('a'.repeat(59));
  });

  it('are unique and survive a new title', async () => {
    const owner = await signIn('owner@ochs2010.test');
    const first = await create(owner, 'Harmattan vote');
    const second = await create(owner, 'Harmattan vote');

    expect(first.slug).toBe('harmattan-vote');
    expect(second.slug).toBe(`harmattan-vote-${second.id.slice(-6)}`);

    const renamed = await call<Created>(`/elections/${first.id}`, owner, {
      method: 'PATCH',
      body: { title: 'Rainy season vote' },
    });
    expect(renamed.body.election).toMatchObject({ slug: 'harmattan-vote', title: 'Rainy season vote' });
  });

  it('are given to mock elections', async () => {
    const owner = await signIn('owner@ochs2010.test');
    const { status, body } = await call<Created>(`/workspaces/${SAMPLE_WORKSPACES.ochs}/mock-elections`, owner, {
      method: 'POST',
      body: { title: 'Dry run', stage: 'open', voters: 1 },
    });

    expect(status).toBe(201);
    expect(body.election.slug).toBe('dry-run');
    expect((await api('/public/elections/dry-run/results')).status).toBe(200);
  });
});

describe('public election links', () => {
  it.each([EXCO.id, EXCO.slug, EXCO.slug.toUpperCase()])('open the election at %s', async (name) => {
    const response = await api(`/public/elections/${name}`);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject(EXCO);
  });

  it('answer not found for a name no election has', async () => {
    expect((await api('/public/elections/no-such-election')).status).toBe(404);
    expect((await api(`/public/elections/${crypto.randomUUID()}`)).status).toBe(404);
  });
});
