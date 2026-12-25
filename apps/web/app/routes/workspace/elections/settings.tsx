import { Form, useNavigation } from 'react-router';
import { Button } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
import { Field, FormMessage, TextInput } from '../../../components/ui/form';
import { ResetCard } from '../../../components/ui/reset-card';
import { api } from '../../../lib/api';
import { useElection } from '../../../lib/election';
import { errorMessage, localTime, text, toLocalInput } from '../../../lib/forms';
import { canReset } from '../../../lib/resets';
import type { Route } from './+types/settings';

export async function clientLoader() {
  return { resettable: await canReset() };
}

export async function clientAction({ params, request }: Route.ClientActionArgs) {
  const form = await request.formData();
  if (form.get('intent') === 'reset') {
    const { error } = await api.POST('/elections/{election}/reset', {
      params: { path: { election: params.election } },
      body: { confirmation: text(form, 'confirmation') ?? '' },
    });

    return error ? { resetError: errorMessage(error) } : { resetOk: 'Election reset to draft.' };
  }

  const { error } = await api.PATCH('/elections/{election}', {
    params: { path: { election: params.election } },
    body: {
      title: text(form, 'title') ?? '',
      opens_at: localTime(form, 'opens_at'),
      closes_at: localTime(form, 'closes_at'),
    },
  });

  return error ? { error: errorMessage(error) } : { ok: 'Saved.' };
}

export default function ElectionSettings({ loaderData, actionData }: Route.ComponentProps) {
  const { view } = useElection();
  const { election } = view;
  const editable = view.rules.ballot_editable;
  const busy = useNavigation().state === 'submitting';

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <Card className="p-6">
        <Form method="post" className="flex flex-col gap-4">
          <Field label="Title">
            <TextInput name="title" required maxLength={120} defaultValue={election.title} disabled={!editable} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Voting opens" hint="In your time zone.">
              <TextInput
                name="opens_at"
                type="datetime-local"
                defaultValue={toLocalInput(election.opens_at)}
                disabled={!editable}
              />
            </Field>
            <Field label="Voting closes">
              <TextInput
                name="closes_at"
                type="datetime-local"
                defaultValue={toLocalInput(election.closes_at)}
                disabled={!editable}
              />
            </Field>
          </div>
          {editable ? (
            <Button type="submit" disabled={busy} className="self-start">
              Save changes
            </Button>
          ) : (
            <FormMessage tone="ok">Voting has started, so these can't be changed.</FormMessage>
          )}
          {actionData && 'error' in actionData && <FormMessage>{actionData.error}</FormMessage>}
          {actionData && 'ok' in actionData && <FormMessage tone="ok">{actionData.ok}</FormMessage>}
        </Form>
      </Card>
      {actionData && 'resetOk' in actionData && <FormMessage tone="ok">{actionData.resetOk}</FormMessage>}
      {loaderData.resettable && (
        <ResetCard
          title="Reset this election"
          confirmation={election.title}
          action="Reset election"
          error={actionData && 'resetError' in actionData ? actionData.resetError : undefined}
        >
          This deletes the votes, results, check-ins and nominations, and takes the election back to draft. Offices,
          candidates, the voter list and roles stay. You can't undo this.
        </ResetCard>
      )}
    </div>
  );
}
