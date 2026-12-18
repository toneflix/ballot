import { Form, useNavigation } from 'react-router';
import { Button } from '../../../components/ui/button';
import { Card, CardHeader } from '../../../components/ui/card';
import { Field, FormMessage, Select, TextInput } from '../../../components/ui/form';
import { RoleList } from '../../../components/ui/role-list';
import { api, expectData } from '../../../lib/api';
import { ELECTION_ROLES, useElection } from '../../../lib/election';
import { roleLabel } from '../../../lib/format';
import { roleAction } from '../../../lib/roles';
import type { Route } from './+types/roles';

const PAGE_SIZE = 100;

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const roles = await api
    .GET('/elections/{election}/roles', {
      params: { path: { election: params.election }, query: { limit: PAGE_SIZE } },
    })
    .then(expectData);

  return { assignments: roles.items };
}

export async function clientAction({ params, request }: Route.ClientActionArgs) {
  return roleAction(params.workspace, await request.formData(), params.election);
}

export default function ElectionRoles({ loaderData, actionData }: Route.ComponentProps) {
  const { view } = useElection();
  const canAssign = view.permissions.includes('assign_election_roles');
  const busy = useNavigation().state === 'submitting';

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <RoleList assignments={loaderData.assignments} canRemove={() => canAssign} />

      {canAssign && (
        <Card>
          <CardHeader title="Assign a role" />
          <Form method="post" className="flex flex-col gap-4 px-5 pb-5">
            <Field label="Email">
              <TextInput name="email" type="email" required placeholder="umpire@example.com" />
            </Field>
            <Field label="Name" hint="Needed only if they have never signed in.">
              <TextInput name="name" maxLength={120} />
            </Field>
            <Field label="Role">
              <Select name="role" defaultValue="umpire">
                {ELECTION_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {roleLabel(role)}
                  </option>
                ))}
              </Select>
            </Field>
            <p className="text-[11px] text-muted">
              An election needs two umpires before it can open. Candidates cannot hold a role in their own election.
            </p>
            <Button type="submit" disabled={busy}>
              Assign
            </Button>
            {actionData && 'error' in actionData && <FormMessage>{actionData.error}</FormMessage>}
            {actionData && 'ok' in actionData && <FormMessage tone="ok">{actionData.ok}</FormMessage>}
          </Form>
        </Card>
      )}
    </div>
  );
}
