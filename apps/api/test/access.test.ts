import { env } from 'cloudflare:workers';
import { D1RoleAssignmentRepository, WasmAuthorizer } from '@ballot/adapters-cloudflare';
import { AccessControl, type User } from '@ballot/app';
import { describe, expect, it } from 'vitest';
import { SAMPLE_ELECTIONS, SAMPLE_WORKSPACES, sampleId } from '../scripts/sample-data';

const access = new AccessControl(new D1RoleAssignmentRepository(env.DB), new WasmAuthorizer());
const owner = { id: sampleId(303) } as User;

describe('AccessControl with D1', () => {
  it('reads an election scope workspace from the election, not the caller', async () => {
    const foreign = sampleId(299);
    await env.DB.prepare(
      "INSERT INTO elections (id, workspace_id, title, status, sample, created_at) VALUES (?, ?, 'Elsewhere', 'draft', 1, '2026-12-18')",
    )
      .bind(foreign, SAMPLE_WORKSPACES.demo)
      .run();

    const spoofed = { type: 'election', workspace_id: SAMPLE_WORKSPACES.ochs, election_id: foreign } as const;
    const own = { type: 'election', workspace_id: SAMPLE_WORKSPACES.ochs, election_id: SAMPLE_ELECTIONS.exco } as const;

    expect(await access.can(owner, 'edit_ballot', spoofed)).toBe(false);
    expect(await access.can(owner, 'edit_ballot', own)).toBe(true);
  });
});
