import type { Schemas } from '@ballot/api-client';
import { useState } from 'react';
import { Form, Link, useNavigation } from 'react-router';
import { LEVEL_LABELS, permissionLabel, permissionsFor, type ScopeType } from '../../lib/access';
import type { FormResult } from '../../lib/roles';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { Checkbox, Field, FormMessage, Select, TextInput } from '../ui/form';

/** Creates a custom role, or edits `role` when one is given. */
export function CustomRoleForm({
  role,
  levels,
  catalog,
  result,
}: {
  role: Schemas['CustomRole'] | undefined;
  levels: ScopeType[];
  catalog: Schemas['AccessCatalog'];
  result: FormResult | undefined;
}) {
  const busy = useNavigation().state === 'submitting';
  const [level, setLevel] = useState<ScopeType>(role?.scope_type ?? levels[0] ?? 'workspace');

  return (
    <Card className="self-start">
      <CardHeader
        title={role ? 'Edit role' : 'New role'}
        action={
          role && (
            <Link to="." className="text-[12px] font-medium text-accent-strong">
              Cancel
            </Link>
          )
        }
      />
      <Form method="post" className="flex flex-col gap-4 px-5 pb-5">
        {role && <input type="hidden" name="id" value={role.id} />}
        <Field label="Name">
          <TextInput name="name" required maxLength={60} defaultValue={role?.name} placeholder="Results desk" />
        </Field>
        <Field label="Description">
          <TextInput name="description" maxLength={200} defaultValue={role?.description ?? ''} />
        </Field>
        <Field label="Given on" hint={role ? 'The level of a role cannot change.' : undefined}>
          <Select
            name="scope_type"
            value={level}
            disabled={Boolean(role)}
            onChange={(event) => setLevel(event.target.value as ScopeType)}
          >
            {levels.map((option) => (
              <option key={option} value={option}>
                {LEVEL_LABELS[option]}
              </option>
            ))}
          </Select>
        </Field>
        {permissionsFor(catalog, level).map((group) => (
          <fieldset key={`${level}-${group.level}`} className="flex flex-col gap-2.5">
            <legend className="mb-2.5 text-[13px] font-medium">{LEVEL_LABELS[group.level]} permissions</legend>
            {group.permissions.map((permission) => (
              <Checkbox
                key={permission}
                name="permission"
                value={permission}
                label={permissionLabel(permission)}
                defaultChecked={role?.permissions.includes(permission)}
              />
            ))}
          </fieldset>
        ))}
        <Button type="submit" disabled={busy}>
          {role ? 'Save role' : 'Create role'}
        </Button>
        {result && 'error' in result && <FormMessage>{result.error}</FormMessage>}
        {result && 'ok' in result && <FormMessage tone="ok">{result.ok}</FormMessage>}
      </Form>
    </Card>
  );
}
