import { Link, redirect, useNavigation } from 'react-router';
import { MockElectionForm, mockElectionFrom } from '../../../components/elections/mock-election-form';
import { buttonClass } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
import { EmptyState } from '../../../components/ui/empty-state';
import { FormMessage } from '../../../components/ui/form';
import { api } from '../../../lib/api';
import { useElection } from '../../../lib/election';
import { errorMessage } from '../../../lib/forms';
import type { Route } from './+types/new-mock';

export async function clientAction({ params, request }: Route.ClientActionArgs) {
  const { data, error } = await api.POST('/workspaces/{workspace}/mock-elections', {
    params: { path: { workspace: params.workspace } },
    body: mockElectionFrom(await request.formData()),
  });
  if (!data) {
    return { error: errorMessage(error) };
  }

  throw redirect(`/w/${params.workspace}/elections/${data.election.id}/mock`);
}

/** Sets up a mock election from the ballot of the election it is opened on. */
export default function NewMock({ actionData }: Route.ComponentProps) {
  const { view, workspace } = useElection();
  const { election, counts } = view;
  const busy = useNavigation().state === 'submitting';
  const base = `/w/${workspace.slug}/elections/${election.id}`;

  if (counts.offices === 0) {
    return (
      <EmptyState title="Nothing to copy yet">
        Add a position and its candidates first, then come back to try them out.{' '}
        <Link to={base} className="font-medium text-accent-strong hover:underline">
          Go to the ballot
        </Link>
      </EmptyState>
    );
  }

  return (
    <Card className="max-w-2xl p-6">
      <h2 className="text-sm font-semibold">Try this election as a mock</h2>
      <p className="mt-1 mb-4 text-[13px] text-muted">
        The mock gets its own copy of the ballot and made-up voters. Nothing you do in it touches the real election, and
        your voters won't hear about it.
      </p>
      <MockElectionForm source={{ election, voters: counts.voters }} busy={busy}>
        <Link to={base} className={buttonClass('soft')}>
          Cancel
        </Link>
      </MockElectionForm>
      {actionData?.error && (
        <div className="mt-4">
          <FormMessage>{actionData.error}</FormMessage>
        </div>
      )}
    </Card>
  );
}
