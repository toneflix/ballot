import type { Schemas } from '@ballot/api-client';
import type { Permission, ScopeType } from './access';
import { api, expectData } from './api';
import { errorMessage, text } from './forms';

export type FormResult = { error: string } | { ok: string };

/** Custom roles offered in one screen. */
const CUSTOM_ROLES = 100;

const outcome = (error: unknown, ok: string): FormResult => (error ? { error: errorMessage(error) } : { ok });

/** What an assign form can offer: the permission catalog and the custom roles usable in a workspace. */
export async function loadAccessChoices(workspace: string) {
  const [catalog, customRoles] = await Promise.all([
    api.GET('/reference/access').then(expectData),
    api
      .GET('/workspaces/{workspace}/custom-roles', {
        params: { path: { workspace }, query: { limit: CUSTOM_ROLES } },
      })
      .then(expectData),
  ]);

  return { catalog, customRoles: customRoles.items };
}

/** The same choices for system-wide access. */
export async function loadSystemAccessChoices() {
  const [catalog, customRoles] = await Promise.all([
    api.GET('/reference/access').then(expectData),
    api.GET('/system/custom-roles', { params: { query: { limit: CUSTOM_ROLES } } }).then(expectData),
  ]);

  return { catalog, customRoles: customRoles.items };
}

/** The assign form's fields. The access choice is a `role:`, `custom:` or `permission:` value. */
function grantBody(form: FormData): Schemas['SystemRoleGrantRequest'] {
  const [kind, value = ''] = String(form.get('access') ?? '').split(/:(.*)/s);

  return {
    email: text(form, 'email') ?? '',
    name: text(form, 'name') ?? undefined,
    ...(kind === 'role' ? { role: value as Schemas['Role'] } : {}),
    ...(kind === 'custom' ? { custom_role_id: value } : {}),
    ...(kind === 'permission' ? { permission: value as Permission } : {}),
  };
}

async function revoke(form: FormData): Promise<FormResult> {
  const { error } = await api.DELETE('/roles/{assignment}', {
    params: { path: { assignment: String(form.get('id') ?? '') } },
  });

  return outcome(error, 'Access removed.');
}

/** Handles the grant and revoke forms shared by the workspace and election roles screens. */
export async function roleAction(workspace: string, form: FormData, electionId?: string): Promise<FormResult> {
  if (form.get('intent') === 'revoke') {
    return revoke(form);
  }

  const { error } = await api.POST('/workspaces/{workspace}/roles', {
    params: { path: { workspace } },
    body: { ...grantBody(form), election_id: electionId ?? text(form, 'election_id') ?? undefined },
  });

  return outcome(error, 'Done. They have access now.');
}

export async function systemRoleAction(form: FormData): Promise<FormResult> {
  if (form.get('intent') === 'revoke') {
    return revoke(form);
  }

  const { error } = await api.POST('/system/roles', { body: grantBody(form) });

  return outcome(error, 'Done. They have access now.');
}

/** Handles the custom role forms. Roles are created in `workspace`, or shared when it is null. */
export async function customRoleAction(workspace: string | null, form: FormData): Promise<FormResult> {
  const id = text(form, 'id');
  if (id && form.get('intent') === 'delete') {
    const { error } = await api.DELETE('/custom-roles/{role}', { params: { path: { role: id } } });

    return outcome(error, 'Role deleted.');
  }

  const changes = {
    name: text(form, 'name') ?? '',
    description: text(form, 'description'),
    permissions: form.getAll('permission') as Permission[],
  };
  if (changes.permissions.length === 0) {
    return { error: 'Choose at least one permission.' };
  }
  if (id) {
    const { error } = await api.PUT('/custom-roles/{role}', { params: { path: { role: id } }, body: changes });

    return outcome(error, 'Role saved.');
  }

  const body = { ...changes, scope_type: String(form.get('scope_type')) as ScopeType };
  const { error } =
    workspace === null
      ? await api.POST('/system/custom-roles', { body })
      : await api.POST('/workspaces/{workspace}/custom-roles', { params: { path: { workspace } }, body });

  return outcome(error, 'Role created.');
}

/** What the system layout shares with its tabs. */
export interface SystemContext {
  permissions: Permission[];
  hasWorkspaces: boolean;
}
