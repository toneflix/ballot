import { Form, Link, redirect, useNavigation } from 'react-router';
import { Button } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
import { Field, FormMessage, Select } from '../../../components/ui/form';
import { api, expectData } from '../../../lib/api';
import { useElection } from '../../../lib/election';
import { statusLabel } from '../../../lib/format';
import { errorMessage } from '../../../lib/forms';
import type { Route } from './+types/mock';

const STAGES = ['nomination', 'accreditation', 'open'] as const;
const BALLOT_COUNTS = [10, 25, 50, 100];

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  return api.GET('/elections/{election}/mock', { params: { path: { election: params.election } } }).then(expectData);
}

export async function clientAction({ params, request }: Route.ClientActionArgs) {
  const form = await request.formData();
  const path = { election: params.election };

  if (form.get('intent') === 'delete') {
    const { error } = await api.DELETE('/elections/{election}/mock', { params: { path } });
    if (error) {
      return { error: errorMessage(error) };
    }

    throw redirect(`/w/${params.workspace}/elections`);
  }

  if (form.get('intent') === 'stage') {
    const stage = STAGES.find((option) => option === form.get('stage')) ?? 'open';
    const { error } = await api.POST('/elections/{election}/mock/stage', { params: { path }, body: { stage } });

    return error ? { error: errorMessage(error) } : { ok: `Moved to “${statusLabel(stage)}”.` };
  }

  const { data, error } = await api.POST('/elections/{election}/mock/ballots', {
    params: { path },
    body: { count: Number(form.get('count')) },
  });

  return data ? { ok: `${data.cast} ${data.cast === 1 ? 'ballot' : 'ballots'} cast.` } : { error: errorMessage(error) };
}

export default function MockControls({ loaderData, actionData }: Route.ComponentProps) {
  const { view, workspace } = useElection();
  const { election } = view;
  const { remaining } = loaderData;
  const busy = useNavigation().state !== 'idle';
  const next = STAGES.slice(STAGES.findIndex((stage) => stage === election.status) + 1);
  const running = election.status !== 'closed' && election.status !== 'published';

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      {actionData && 'error' in actionData && <FormMessage>{actionData.error}</FormMessage>}
      {actionData && 'ok' in actionData && <FormMessage tone="ok">{actionData.ok}</FormMessage>}

      {running && next.length > 0 && (
        <Card className="p-6">
          <h2 className="text-sm font-semibold">Move to the next stage</h2>
          <p className="mt-1 mb-4 text-[13px] text-muted">Stages only move forward.</p>
          <Form method="post" className="flex flex-wrap gap-2">
            <input type="hidden" name="intent" value="stage" />
            {next.map((stage, index) => (
              <Button key={stage} name="stage" value={stage} variant={index === 0 ? 'primary' : 'soft'} disabled={busy}>
                {statusLabel(stage)}
              </Button>
            ))}
          </Form>
        </Card>
      )}

      {election.status === 'open' && (
        <Card className="p-6">
          <h2 className="text-sm font-semibold">Simulate ballots</h2>
          <p className="mt-1 mb-4 text-[13px] text-muted">
            {remaining > 0
              ? `${remaining} simulated ${remaining === 1 ? 'voter has' : 'voters have'} not voted yet. Their choices are random.`
              : 'Every simulated voter has voted.'}
          </p>
          <Form method="post" className="flex items-end gap-3">
            <Field label="How many">
              <Select name="count" defaultValue={25} disabled={remaining === 0}>
                {BALLOT_COUNTS.map((count) => (
                  <option key={count} value={count}>
                    {count} ballots
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit" disabled={busy || remaining === 0}>
              Cast ballots
            </Button>
          </Form>
        </Card>
      )}

      <Card className="p-6">
        <h2 className="text-sm font-semibold">Try it yourself</h2>
        <ul className="mt-2 flex flex-col gap-2 text-[13px] text-muted">
          <li>
            <Link to={`/vote/${election.slug}`} className="font-medium text-accent-strong hover:underline">
              Vote as a tester
            </Link>{' '}
            with your own email. You are on the voter list, and so are the testers you added.
          </li>
          <li>
            <Link
              to={`/w/${workspace.slug}/elections/${election.id}/umpire`}
              className="font-medium text-accent-strong hover:underline"
            >
              Open the umpire console
            </Link>
            . Whoever created this mock election is one of its umpires.
          </li>
          <li>
            <Link
              to={`/w/${workspace.slug}/elections/${election.id}/results`}
              className="font-medium text-accent-strong hover:underline"
            >
              Close voting and sign the results
            </Link>
            . Signing takes two umpires, so add a second one under Roles.
          </li>
        </ul>
      </Card>

      <Card className="p-6">
        <h2 className="text-sm font-semibold">Delete this mock election</h2>
        <p className="mt-1 mb-4 text-[13px] text-muted">
          This removes its ballots, simulated voters and results. You can't undo it.
        </p>
        <Form method="post">
          <Button name="intent" value="delete" variant="danger" disabled={busy}>
            Delete mock election
          </Button>
        </Form>
      </Card>
    </div>
  );
}
