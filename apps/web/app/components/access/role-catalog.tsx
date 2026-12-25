import type { Schemas } from '@ballot/api-client';
import type { ReactNode } from 'react';
import { Form, Link } from 'react-router';
import { LEVEL_LABELS, type Permission, permissionLabel, type ScopeType } from '../../lib/access';
import { roleLabel } from '../../lib/format';
import { Badge } from '../ui/badge';
import { PlainButton } from '../ui/button';
import { Card } from '../ui/card';

function RoleRow({
  name,
  level,
  description,
  permissions,
  actions,
}: {
  name: string;
  level: ScopeType;
  description?: string | null;
  permissions: Permission[];
  actions?: ReactNode;
}) {
  const shown = permissions.filter((permission) => permission !== 'view_workspace_profile');

  return (
    <li className="border-t border-canvas px-5 py-4 first:border-0">
      <div className="flex items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2 text-[13px] font-medium">
          <span className="truncate">{name}</span>
          <Badge>{LEVEL_LABELS[level]}</Badge>
        </p>
        {actions}
      </div>
      {description && <p className="mt-1 text-[13px] text-muted">{description}</p>}
      <details className="mt-1.5 text-[12px] text-muted">
        <summary className="w-fit cursor-pointer hover:text-ink">
          {shown.length} {shown.length === 1 ? 'permission' : 'permissions'}
        </summary>
        <ul className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {shown.map((permission) => (
            <li key={permission}>{permissionLabel(permission)}</li>
          ))}
        </ul>
      </details>
    </li>
  );
}

/** Custom roles, editable where allowed, above the fixed built-in ones. */
export function RoleCatalog({
  customRoles,
  builtInRoles,
  canEdit,
}: {
  customRoles: Schemas['CustomRole'][];
  builtInRoles: Schemas['AccessCatalog']['roles'];
  canEdit: (role: Schemas['CustomRole']) => boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <section>
        <h2 className="mb-3 text-sm font-semibold">Custom roles</h2>
        <Card>
          {customRoles.length === 0 ? (
            <p className="px-5 py-6 text-[13px] text-muted">You haven't made any roles yet.</p>
          ) : (
            <ul>
              {customRoles.map((role) => (
                <RoleRow
                  key={role.id}
                  name={role.name}
                  level={role.scope_type}
                  description={role.description}
                  permissions={role.permissions}
                  actions={
                    canEdit(role) ? (
                      <span className="flex shrink-0 items-center gap-4 text-[12px] font-medium">
                        <Link to={`?edit=${role.id}`} className="text-accent-strong">
                          Edit
                        </Link>
                        <Form method="post">
                          <input type="hidden" name="intent" value="delete" />
                          <input type="hidden" name="id" value={role.id} />
                          <PlainButton type="submit" className="text-muted hover:text-danger-fg">
                            Delete
                          </PlainButton>
                        </Form>
                      </span>
                    ) : (
                      <span className="shrink-0 text-[12px] text-muted">Shared</span>
                    )
                  }
                />
              ))}
            </ul>
          )}
        </Card>
      </section>
      <section>
        <h2 className="mb-3 text-sm font-semibold">Ready-made roles</h2>
        <Card>
          <ul>
            {builtInRoles.map((entry) => (
              <RoleRow
                key={entry.role}
                name={roleLabel(entry.role)}
                level={entry.scope_type}
                permissions={entry.permissions}
              />
            ))}
          </ul>
        </Card>
      </section>
    </div>
  );
}
