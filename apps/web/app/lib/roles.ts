import type { Schemas } from '@ballot/api-client';
import { api } from './api';
import { errorMessage, text } from './forms';

/** Handles the grant and revoke forms shared by the workspace and election roles screens. */
export async function roleAction(workspace: string, form: FormData, electionId?: string) {
  if (form.get('intent') === 'revoke') {
    const { error } = await api.DELETE('/roles/{assignment}', {
      params: { path: { assignment: String(form.get('id') ?? '') } },
    });

    return error ? { error: errorMessage(error) } : { ok: 'Role removed.' };
  }

  const role = String(form.get('role') ?? '') as Schemas['RoleGrantRequest']['role'];
  const { error } = await api.POST('/workspaces/{workspace}/roles', {
    params: { path: { workspace } },
    body: {
      email: text(form, 'email') ?? '',
      name: text(form, 'name') ?? undefined,
      role,
      election_id: electionId ?? text(form, 'election_id') ?? undefined,
    },
  });

  return error ? { error: errorMessage(error) } : { ok: 'Role assigned.' };
}
