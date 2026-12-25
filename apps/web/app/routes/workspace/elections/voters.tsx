import { Form, Link, useNavigation, useSearchParams } from 'react-router';
import { Badge } from '../../../components/ui/badge';
import { Button, PlainButton } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
import { FormMessage, TextInput } from '../../../components/ui/form';
import { api, expectData } from '../../../lib/api';
import { useElection } from '../../../lib/election';
import { errorMessage } from '../../../lib/forms';
import type { Route } from './+types/voters';

const PAGE_SIZE = 50;

export async function clientLoader({ params, request }: Route.ClientLoaderArgs) {
  const search = new URL(request.url).searchParams;
  const voters = await api
    .GET('/elections/{election}/voters', {
      params: {
        path: { election: params.election },
        query: { limit: PAGE_SIZE, cursor: search.get('cursor') ?? undefined, q: search.get('q') ?? undefined },
      },
    })
    .then(expectData);

  return { voters };
}

export async function clientAction({ params, request }: Route.ClientActionArgs) {
  const form = await request.formData();
  const path = { election: params.election };

  if (form.get('intent') === 'remove') {
    const { error } = await api.DELETE('/elections/{election}/voters/{entry}', {
      params: { path: { ...path, entry: String(form.get('id') ?? '') } },
    });

    return error ? { error: errorMessage(error) } : { ok: 'Voter removed from the list.' };
  }

  // The API lists the registry in batches; keep going until it reports no cursor.
  let cursor: string | undefined;
  let added = 0;
  do {
    const { data, error } = await api.POST('/elections/{election}/voters/from-registry', {
      params: { path },
      body: { cursor },
    });
    if (!data) {
      return {
        error: `${errorMessage(error)} ${added.toLocaleString('en')} members were added before it stopped. Run it again to add the rest.`,
      };
    }

    added += data.added;
    cursor = data.next_cursor ?? undefined;
  } while (cursor);

  return { ok: `${added.toLocaleString('en')} members added to the list.` };
}

function contact(voter: { member: { email: string | null; phone: string | null } }) {
  if (voter.member.email) {
    return null;
  }

  return voter.member.phone ? <Badge>Phone only</Badge> : <Badge tone="warn">No contact, needs an ID check</Badge>;
}

export default function Voters({ loaderData, actionData }: Route.ComponentProps) {
  const { voters } = loaderData;
  const { view, workspace, workspacePermissions } = useElection();
  const [params] = useSearchParams();
  const busy = useNavigation().state === 'submitting';
  const editable = view.permissions.includes('edit_voter_list') && view.rules.voter_list_editable;
  const canImport = editable && workspacePermissions.includes('run_imports');

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Form method="get" className="flex w-full max-w-sm gap-2">
          <TextInput name="q" defaultValue={params.get('q') ?? ''} placeholder="Search voters" className="h-9" />
          <Button type="submit" variant="secondary" className="h-9 px-3 text-[13px]">
            Search
          </Button>
        </Form>
        {editable && (
          <div className="flex flex-wrap gap-2">
            {canImport && (
              <Link
                to={`/w/${workspace.slug}/registry?election=${view.election.id}`}
                className="inline-flex h-10 items-center rounded-xl bg-white px-4 text-sm font-semibold shadow-card hover:bg-canvas"
              >
                Import voters
              </Link>
            )}
            <Form method="post">
              <input type="hidden" name="intent" value="add_registry" />
              <Button type="submit" disabled={busy}>
                {busy ? 'Adding…' : 'Add all members'}
              </Button>
            </Form>
          </div>
        )}
      </div>

      {!view.rules.voter_list_editable && (
        <div className="mb-4">
          <FormMessage tone="ok">Voters have started checking in, so this list can't be changed.</FormMessage>
        </div>
      )}
      {actionData && 'error' in actionData && (
        <div className="mb-4">
          <FormMessage>{actionData.error}</FormMessage>
        </div>
      )}
      {actionData && 'ok' in actionData && (
        <div className="mb-4">
          <FormMessage tone="ok">{actionData.ok}</FormMessage>
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h2 className="text-sm font-semibold">Voter list</h2>
          <span className="text-[12px] text-muted">{view.counts.voters.toLocaleString('en')} listed</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[13px]">
            <thead className="text-[11px] text-muted">
              <tr>
                <th className="px-5 py-2.5 font-medium">Name</th>
                <th className="px-5 py-2.5 font-medium">Member number</th>
                <th className="px-5 py-2.5 font-medium">Email</th>
                <th className="px-5 py-2.5 font-medium">Phone</th>
                <th className="px-5 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {voters.items.map((voter) => (
                <tr key={voter.id} className="border-t border-canvas">
                  <td className="whitespace-nowrap px-5 py-3 font-medium">{voter.member.full_name}</td>
                  <td className="whitespace-nowrap px-5 py-3 text-muted">{voter.member.external_ref ?? '–'}</td>
                  <td className="px-5 py-3">{voter.member.email ?? contact(voter)}</td>
                  <td className="px-5 py-3 font-mono text-[12px]">{voter.member.phone ?? '–'}</td>
                  <td className="px-5 py-3 text-right">
                    {editable && (
                      <Form method="post">
                        <input type="hidden" name="intent" value="remove" />
                        <input type="hidden" name="id" value={voter.id} />
                        <PlainButton type="submit" className="text-[12px] font-medium text-muted hover:text-danger-fg">
                          Remove
                        </PlainButton>
                      </Form>
                    )}
                  </td>
                </tr>
              ))}
              {voters.items.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-6 text-muted">
                    {params.get('q') ? 'No voters found.' : 'Nobody is on the list yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {voters.next_cursor && (
          <div className="border-t border-canvas px-5 py-3 text-right text-[13px]">
            <Link
              to={`?${new URLSearchParams({ ...Object.fromEntries(params), cursor: voters.next_cursor })}`}
              className="font-medium text-accent-strong"
            >
              Next page
            </Link>
          </div>
        )}
      </Card>
    </>
  );
}
