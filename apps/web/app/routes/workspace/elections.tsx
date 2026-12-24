import { Form, Link, redirect, useNavigation } from 'react-router';
import { MockElectionForm, mockElectionFrom } from '../../components/elections/mock-election-form';
import { MockBadge, StatusBadge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { EmptyState } from '../../components/ui/empty-state';
import { Field, FormMessage, TextInput } from '../../components/ui/form';
import { PageHeader } from '../../components/ui/page-header';
import { api, expectData } from '../../lib/api';
import { shortDate, statusLabel } from '../../lib/format';
import { errorMessage, localTime, text } from '../../lib/forms';
import { workspaceViews } from '../../lib/workspace';
import type { Route } from './+types/elections';

const PAGE_SIZE = 25;

export const meta: Route.MetaFunction = () => [{ title: 'Elections · Toneflix Ballot' }];

export async function clientLoader({ params, request }: Route.ClientLoaderArgs) {
  const view = await workspaceViews.load(params.workspace);
  const cursor = new URL(request.url).searchParams.get('cursor') ?? undefined;
  const elections = await api
    .GET('/workspaces/{workspace}/elections', {
      params: {
        path: { workspace: view.workspace.id },
        query: { limit: PAGE_SIZE, cursor },
      },
    })
    .then(expectData);

  return {
    workspace: view.workspace,
    canCreate: view.permissions.includes('create_election'),
    elections,
  };
}

export async function clientAction({ params, request }: Route.ClientActionArgs) {
  const form = await request.formData();
  if (form.get('intent') === 'mock') {
    const { data, error } = await api.POST('/workspaces/{workspace}/mock-elections', {
      params: { path: { workspace: params.workspace } },
      body: mockElectionFrom(form),
    });
    if (!data) {
      return { mockError: errorMessage(error) };
    }

    throw redirect(`/w/${params.workspace}/elections/${data.election.id}/mock`);
  }

  const { data, error } = await api.POST('/workspaces/{workspace}/elections', {
    params: { path: { workspace: params.workspace } },
    body: {
      title: text(form, 'title') ?? '',
      opens_at: localTime(form, 'opens_at'),
      closes_at: localTime(form, 'closes_at'),
    },
  });
  if (!data) {
    return { error: errorMessage(error) };
  }

  throw redirect(`/w/${params.workspace}/elections/${data.election.id}`);
}

export default function Elections({ loaderData, actionData }: Route.ComponentProps) {
  const { workspace, canCreate, elections } = loaderData;
  const busy = useNavigation().state === 'submitting';
  const base = `/w/${workspace.slug}/elections`;
  const error = actionData && 'error' in actionData ? actionData.error : undefined;
  const mockError = actionData && 'mockError' in actionData ? actionData.mockError : undefined;

  return (
    <>
      <PageHeader eyebrow={workspace.name} title="Elections" />

      {canCreate && (
        <div className="mb-6 flex flex-wrap gap-3">
          <details className="open:basis-full" open={Boolean(error)}>
            <summary className="inline-flex h-10 cursor-pointer list-none items-center rounded-xl bg-accent-strong px-4 text-sm font-semibold text-white shadow-button hover:bg-[#b33a0e] [&::-webkit-details-marker]:hidden">
              + New election
            </summary>
            <Card className="mt-3 p-5">
              <Form method="post" className="grid gap-4 md:grid-cols-[2fr_1fr_1fr_auto] md:items-end">
                <Field label="Title">
                  <TextInput name="title" required maxLength={120} placeholder="2026 exco election" />
                </Field>
                <Field label="Voting opens">
                  <TextInput name="opens_at" type="datetime-local" />
                </Field>
                <Field label="Voting closes">
                  <TextInput name="closes_at" type="datetime-local" />
                </Field>
                <Button type="submit" disabled={busy}>
                  Create draft
                </Button>
              </Form>
              {error && (
                <div className="mt-4">
                  <FormMessage>{error}</FormMessage>
                </div>
              )}
            </Card>
          </details>
          <details className="open:basis-full" open={Boolean(mockError)}>
            <summary className="inline-flex h-10 cursor-pointer list-none items-center rounded-xl bg-white px-4 text-sm font-semibold shadow-card hover:bg-canvas [&::-webkit-details-marker]:hidden">
              + Mock election
            </summary>
            <Card className="mt-3 p-5">
              <p className="mb-4 text-[13px] text-muted">
                A full rehearsal with simulated voters. It is labelled as a mock on every page.
              </p>
              <MockElectionForm elections={elections.items.filter((election) => !election.mock)} busy={busy} />
              {mockError && (
                <div className="mt-4">
                  <FormMessage>{mockError}</FormMessage>
                </div>
              )}
            </Card>
          </details>
        </div>
      )}

      {elections.items.length === 0 ? (
        <EmptyState title="No elections yet">
          {canCreate
            ? 'Create a draft to start adding offices and candidates.'
            : 'Elections you are part of appear here.'}
        </EmptyState>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-[13px]">
              <thead className="text-[11px] text-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">Election</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Opens</th>
                  <th className="px-5 py-3 font-medium">Closes</th>
                </tr>
              </thead>
              <tbody>
                {elections.items.map((election) => (
                  <tr key={election.id} className="border-t border-canvas hover:bg-canvas/60">
                    <td className="px-5 py-3.5 font-medium">
                      <Link to={`${base}/${election.id}`} className="hover:text-accent-strong">
                        {election.title}
                      </Link>
                      {election.mock && (
                        <span className="ml-2">
                          <MockBadge />
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={election.status} label={statusLabel(election.status)} />
                    </td>
                    <td className="px-5 py-3.5 text-muted">{shortDate(election.opens_at)}</td>
                    <td className="px-5 py-3.5 text-muted">{shortDate(election.closes_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {elections.next_cursor && (
            <div className="border-t border-canvas px-5 py-3 text-right text-[13px]">
              <Link to={`?cursor=${elections.next_cursor}`} className="font-medium text-accent-strong">
                Next page
              </Link>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
