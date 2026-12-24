import type { Schemas } from '@ballot/api-client';
import type { ReactNode } from 'react';
import { Form, useNavigation } from 'react-router';
import { LEVEL_LABELS, type Permission, permissionLabel, permissionsFor, type ScopeType } from '../../lib/access';
import { roleLabel } from '../../lib/format';
import type { FormResult } from '../../lib/roles';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { Field, FormMessage, Select, TextInput } from '../ui/form';

interface AssignAccessCardProps {
  /** Levels access can be given at from this screen, widest first. */
  levels: ScopeType[];
  catalog: Schemas['AccessCatalog'];
  customRoles: Schemas['CustomRole'][];
  /** What the signed-in user may do here. Owner and super admin are offered only to those who can assign them. */
  permissions: Permission[];
  defaultRole: Schemas['Role'];
  result: FormResult | undefined;
  /** Extra fields, such as which election. */
  children?: ReactNode;
}

/** Gives a person a built-in role, a custom role or a single permission. */
export function AssignAccessCard({
  levels,
  catalog,
  customRoles,
  permissions,
  defaultRole,
  result,
  children,
}: AssignAccessCardProps) {
  const busy = useNavigation().state === 'submitting';
  const guarded: Partial<Record<Schemas['Role'], Permission>> = {
    owner: 'assign_workspace_owner',
    super_admin: 'assign_super_admin',
  };
  const roles = catalog.roles.filter(({ role }) => {
    const needed = guarded[role];

    return !needed || permissions.includes(needed);
  });
  const single = new Map(
    levels
      .flatMap((level) => permissionsFor(catalog, level))
      .flatMap((group) => {
        return group.permissions.map((permission) => [permission, group.level] as const);
      }),
  );

  return (
    <Card className="self-start">
      <CardHeader title="Give access" />
      <Form method="post" className="flex flex-col gap-4 px-5 pb-5">
        <Field label="Email">
          <TextInput name="email" type="email" required placeholder="name@example.com" />
        </Field>
        <Field label="Name" hint="Needed only if they have never signed in.">
          <TextInput name="name" maxLength={120} />
        </Field>
        <Field label="Role or permission">
          <Select name="access" defaultValue={`role:${defaultRole}`}>
            {levels.map((level) => (
              <optgroup key={level} label={`${LEVEL_LABELS[level]} roles`}>
                {roles
                  .filter((entry) => entry.scope_type === level)
                  .map(({ role }) => (
                    <option key={role} value={`role:${role}`}>
                      {roleLabel(role)}
                    </option>
                  ))}
                {customRoles
                  .filter((role) => role.scope_type === level)
                  .map((role) => (
                    <option key={role.id} value={`custom:${role.id}`}>
                      {role.name} (custom)
                    </option>
                  ))}
              </optgroup>
            ))}
            {(Object.keys(LEVEL_LABELS) as ScopeType[])
              .filter((level) => [...single.values()].includes(level))
              .map((level) => (
                <optgroup key={level} label={`Single permission: ${LEVEL_LABELS[level].toLowerCase()}`}>
                  {[...single]
                    .filter(([, scope]) => scope === level)
                    .map(([permission]) => (
                      <option key={permission} value={`permission:${permission}`}>
                        {permissionLabel(permission)}
                      </option>
                    ))}
                </optgroup>
              ))}
          </Select>
        </Field>
        {children}
        <Button type="submit" disabled={busy}>
          Give access
        </Button>
        {result && 'error' in result && <FormMessage>{result.error}</FormMessage>}
        {result && 'ok' in result && <FormMessage tone="ok">{result.ok}</FormMessage>}
      </Form>
    </Card>
  );
}
