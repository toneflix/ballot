import type { Schemas } from '@ballot/api-client';
import { Form, Link, useNavigation } from 'react-router';
import { ElectionStages } from '../../../components/elections/election-stages';
import { Avatar } from '../../../components/ui/avatar';
import { Badge } from '../../../components/ui/badge';
import { Button, PlainButton } from '../../../components/ui/button';
import { Card, CardHeader } from '../../../components/ui/card';
import { EmptyState } from '../../../components/ui/empty-state';
import { Checkbox, Field, FormMessage, TextInput } from '../../../components/ui/form';
import { api, apiUrl, expectData } from '../../../lib/api';
import { ELECTION_ROLES, useElection } from '../../../lib/election';
import { roleLabel, shortDate } from '../../../lib/format';
import { errorMessage, text } from '../../../lib/forms';
import type { Route } from './+types/ballot';

/** Election roles counted in the sidebar. Elections have few officials, so one page covers them. */
const ROLES_PAGE = 100;

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const path = { election: params.election };
  const [ballot, roles, stages] = await Promise.all([
    api.GET('/elections/{election}/ballot', { params: { path } }).then(expectData),
    api.GET('/elections/{election}/roles', { params: { path, query: { limit: ROLES_PAGE } } }).then(expectData),
    api
      .GET('/elections/{election}/stages', { params: { path } })
      .then((result) => (result.response.status === 403 ? { stages: [] } : expectData(result))),
  ]);

  return { offices: ballot.offices, roles: roles.items, stages: stages.stages };
}

export async function clientAction({ params, request }: Route.ClientActionArgs) {
  const form = await request.formData();
  const intent = form.get('intent');
  const id = String(form.get('id') ?? '');
  const office = {
    title: text(form, 'title') ?? '',
    seats: Number(form.get('seats') ?? 1),
    allow_abstain: form.get('allow_abstain') === 'on',
  };

  const result = await (async () => {
    switch (intent) {
      case 'open_stage':
        return api.POST('/elections/{election}/stages', {
          params: { path: { election: params.election } },
          body: { stage: String(form.get('stage')) as Schemas['ElectionStage'] },
        });
      case 'add_office':
        return api.POST('/elections/{election}/offices', {
          params: { path: { election: params.election } },
          body: office,
        });
      case 'update_office':
        return api.PATCH('/offices/{office}', { params: { path: { office: id } }, body: office });
      case 'remove_office':
        return api.DELETE('/offices/{office}', { params: { path: { office: id } } });
      case 'add_candidate':
        return api.POST('/elections/{election}/candidates', {
          params: { path: { election: params.election } },
          body: { office_id: id, name: text(form, 'name'), statement: text(form, 'statement') },
        });
      case 'remove_candidate':
        return api.DELETE('/candidates/{candidate}', { params: { path: { candidate: id } } });
      case 'photo': {
        const file = form.get('photo');
        if (!(file instanceof File) || file.size === 0) {
          return { error: { error: { message: 'Choose a photo first.' } } };
        }

        return api.PUT('/candidates/{candidate}/photo', {
          params: { path: { candidate: id } },
          body: file as unknown as string,
          bodySerializer: (body: unknown) => body as BodyInit,
          headers: { 'Content-Type': file.type },
        });
      }
      default:
        return { error: { error: { message: 'Unknown action.' } } };
    }
  })();

  return 'error' in result && result.error
    ? { error: errorMessage(result.error), target: id || String(intent) }
    : { ok: true };
}

function OfficeCard({
  office,
  editable,
  error,
}: {
  office: Schemas['OfficeWithCandidates'];
  editable: boolean;
  error: string | null;
}) {
  return (
    <Card className="flex flex-col">
      <CardHeader
        title={office.title}
        action={
          <span className="text-[11px] text-muted">
            {office.seats} seat{office.seats > 1 ? 's' : ''} · abstain {office.allow_abstain ? 'on' : 'off'}
          </span>
        }
      />
      <ul className="flex-1 px-5">
        {office.candidates.map((candidate) => (
          <li key={candidate.id} className="flex items-center gap-3 py-2 text-[13px]">
            {candidate.has_photo ? (
              <img
                src={apiUrl(`/candidates/${candidate.id}/photo`)}
                alt=""
                className="size-8 shrink-0 rounded-full object-cover"
              />
            ) : (
              <Avatar name={candidate.name} />
            )}
            <span className="flex-1 truncate font-medium">{candidate.name}</span>
            {!candidate.has_photo && <Badge tone="warn">No photo</Badge>}
            {editable && (
              <details className="relative">
                <summary className="cursor-pointer list-none rounded-lg px-2 py-1 text-muted hover:bg-canvas [&::-webkit-details-marker]:hidden">
                  ···
                </summary>
                <div className="absolute right-0 z-10 mt-1 w-64 rounded-xl bg-white p-3 shadow-card ring-1 ring-black/5">
                  <Form method="post" encType="multipart/form-data" className="flex flex-col gap-2">
                    <input type="hidden" name="intent" value="photo" />
                    <input type="hidden" name="id" value={candidate.id} />
                    <input type="file" name="photo" accept="image/png,image/jpeg,image/webp" className="text-[12px]" />
                    <Button type="submit" variant="secondary" className="h-8 text-[12px]">
                      Upload photo
                    </Button>
                  </Form>
                  <Form method="post" className="mt-2">
                    <input type="hidden" name="intent" value="remove_candidate" />
                    <input type="hidden" name="id" value={candidate.id} />
                    <PlainButton type="submit" className="text-[12px] font-medium text-danger-fg hover:underline">
                      Remove candidate
                    </PlainButton>
                  </Form>
                </div>
              </details>
            )}
          </li>
        ))}
        {office.candidates.length === 0 && <li className="py-2 text-[13px] text-muted">No candidates yet.</li>}
      </ul>
      {editable && (
        <div className="px-5 pt-2 pb-5">
          <Form method="post" className="flex gap-2">
            <input type="hidden" name="intent" value="add_candidate" />
            <input type="hidden" name="id" value={office.id} />
            <TextInput name="name" required maxLength={120} placeholder="Add a candidate" className="h-9" />
            <Button type="submit" variant="secondary" className="h-9 shrink-0 px-3 text-[13px]">
              Add
            </Button>
          </Form>
          {error && (
            <div className="mt-2">
              <FormMessage>{error}</FormMessage>
            </div>
          )}
          <Form method="post" className="mt-3">
            <input type="hidden" name="intent" value="remove_office" />
            <input type="hidden" name="id" value={office.id} />
            <PlainButton type="submit" className="text-[12px] text-muted hover:text-danger-fg">
              Remove office
            </PlainButton>
          </Form>
        </div>
      )}
    </Card>
  );
}

export default function BallotEditor({ loaderData, actionData }: Route.ComponentProps) {
  const { offices, roles, stages } = loaderData;
  const { view, workspace } = useElection();
  const busy = useNavigation().state === 'submitting';
  const editable = view.permissions.includes('edit_ballot') && view.rules.ballot_editable;
  const errorFor = (target: string) =>
    actionData && 'error' in actionData && actionData.target === target ? actionData.error : null;
  const count = (role: string) =>
    role === 'umpire' ? view.counts.umpires : roles.filter((grant) => grant.role === role).length;
  const base = `/w/${workspace.slug}/elections/${view.election.id}`;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      {!view.election.mock && stages.length > 0 && (
        <div className="lg:col-span-2">
          <ElectionStages election={view.election} stages={stages} base={base} error={errorFor('open_stage')} />
        </div>
      )}
      <div>
        {!view.rules.ballot_editable && (
          <div className="mb-4">
            <FormMessage tone="ok">Voting has started, so the ballot can't be changed.</FormMessage>
          </div>
        )}
        {offices.length === 0 && !editable ? (
          <EmptyState title="No offices yet">Offices and candidates show up here.</EmptyState>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {offices.map((office) => (
              <OfficeCard key={office.id} office={office} editable={editable} error={errorFor(office.id)} />
            ))}
          </div>
        )}

        {editable && (
          <details
            className="mt-4 rounded-2xl border border-dashed border-graphite-300"
            open={Boolean(errorFor('add_office'))}
          >
            <summary className="cursor-pointer list-none py-3 text-center text-[13px] font-medium text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
              + Add office
            </summary>
            <Form method="post" className="grid gap-4 px-5 pb-5 md:grid-cols-[2fr_90px_auto_auto] md:items-end">
              <input type="hidden" name="intent" value="add_office" />
              <Field label="Office">
                <TextInput name="title" required maxLength={120} placeholder="Treasurer" />
              </Field>
              <Field label="Seats">
                <TextInput name="seats" type="number" min={1} max={10} defaultValue={1} />
              </Field>
              <div className="pb-2.5">
                <Checkbox name="allow_abstain" label="Let voters abstain" defaultChecked />
              </div>
              <Button type="submit" disabled={busy}>
                Add office
              </Button>
              {errorFor('add_office') && (
                <div className="md:col-span-4">
                  <FormMessage>{errorFor('add_office')}</FormMessage>
                </div>
              )}
            </Form>
          </details>
        )}
      </div>

      <aside className="flex flex-col gap-4">
        <Card>
          <CardHeader title="Schedule" />
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 px-5 pb-5 text-[13px]">
            <dt className="text-muted">Voting opens</dt>
            <dd className="text-right">{shortDate(view.election.opens_at)}</dd>
            <dt className="text-muted">Voting closes</dt>
            <dd className="text-right">{shortDate(view.election.closes_at)}</dd>
            <dt className="text-muted">Listed voters</dt>
            <dd className="text-right">{view.counts.voters}</dd>
          </dl>
        </Card>
        <Card>
          <CardHeader
            title="Election roles"
            action={
              <Link to={`${base}/roles`} className="text-[12px] font-medium text-accent-strong">
                Manage
              </Link>
            }
          />
          <dl className="grid grid-cols-[1fr_auto] gap-y-2 px-5 pb-5 text-[13px]">
            {ELECTION_ROLES.map((role) => (
              <div key={role} className="contents">
                <dt>{roleLabel(role)}s</dt>
                <dd className="text-right">
                  {role === 'umpire' && count(role) < 2 ? (
                    <Badge tone="warn">{count(role)} of 2 needed</Badge>
                  ) : role === 'umpire' ? (
                    <Badge tone="accent">{count(role)} of 2 needed</Badge>
                  ) : (
                    count(role)
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </Card>
      </aside>
    </div>
  );
}
