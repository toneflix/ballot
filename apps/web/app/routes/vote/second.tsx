import { useState } from 'react';
import { data, Form, redirect, useNavigation, useSearchParams } from 'react-router';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { bigButtonClass, VoterNotice, VoterScreen } from '../../components/voter/voter-screen';
import { api, errorMessage, expectPublic } from '../../lib/api';
import { stageLabel } from '../../lib/nominations';
import type { Route } from './+types/second';

export const meta: Route.MetaFunction = ({ loaderData }) => [
  {
    title: loaderData
      ? `Second ${loaderData.nomination.nominee_name} · Toneflix Ballot`
      : 'Nomination · Toneflix Ballot',
  },
];

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const [election, nomination] = await Promise.all([
    api
      .GET('/public/elections/{election}', {
        params: { path: { election: params.election } },
      })
      .then((result) => expectPublic(result)),
    api
      .GET('/public/nominations/{nomination}', {
        params: { path: { nomination: params.nomination } },
      })
      .then((result) => expectPublic(result)),
  ]);
  if (nomination.election_id !== election.id) {
    throw data('Not found', { status: 404 });
  }

  return { election, nomination };
}

export async function clientAction({ params, request }: Route.ClientActionArgs) {
  const { error, response } = await api.POST('/public/nominations/{nomination}/seconds', {
    params: { path: { nomination: params.nomination } },
  });
  if (response.status === 401) {
    const next = encodeURIComponent(new URL(request.url).pathname);

    return redirect(`/vote/${params.election}?for=nominate&next=${next}`);
  }
  if (!response.ok) {
    return { error: errorMessage(error), seconded: false };
  }

  return { error: null, seconded: true };
}

function ShareLink() {
  const [copied, setCopied] = useState(false);
  const url = typeof window === 'undefined' ? '' : `${window.location.origin}${window.location.pathname}`;

  return (
    <section className="rounded-2xl bg-white p-5 shadow-card">
      <h2 className="text-sm font-semibold">Nomination sent</h2>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
        Now share this link with people who'll back it. We've told the person you nominated.
      </p>
      <p className="mt-3 truncate rounded-xl bg-canvas px-3.5 py-3 font-mono text-xs">{url}</p>
      <Button
        variant="soft"
        className="mt-3 w-full"
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setCopied(true);
        }}
      >
        {copied ? 'Copied' : 'Copy link'}
      </Button>
    </section>
  );
}

export default function Second({ loaderData, actionData }: Route.ComponentProps) {
  const { election, nomination } = loaderData;
  const submitting = useNavigation().state === 'submitting';
  const [params] = useSearchParams();
  const justMade = params.has('new');
  const needed = nomination.stage.stage === 'awaiting_seconders';
  const stage = nomination.stage.stage;

  return (
    <VoterScreen
      workspace={election.workspace.name}
      mock={election.mock}
      title={`${nomination.nominee_name} for ${nomination.office.title}`}
      subtitle={`${election.title} · nominated by ${nomination.nominator_name}`}
    >
      <div className="flex flex-col gap-5">
        {justMade && <ShareLink />}
        <section className="rounded-2xl bg-white p-5 shadow-card">
          <p className="text-[11px] font-semibold tracking-wider text-muted uppercase">Why they were nominated</p>
          <p className="mt-2 text-[15px] leading-relaxed">"{nomination.reason}"</p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>
              Backed by {nomination.seconds} of {nomination.seconders_required}
            </span>
            <Badge tone={stage === 'rejected' || stage === 'withdrawn' ? 'neutral' : 'accent'} dot>
              {stageLabel(nomination.stage)}
            </Badge>
          </div>
        </section>
        {actionData?.error && <VoterNotice>{actionData.error}</VoterNotice>}
        {actionData?.seconded && <VoterNotice tone="accent">Thanks for backing this nomination.</VoterNotice>}
        {needed && !justMade && !actionData?.seconded && (
          <Form method="post">
            <Button type="submit" disabled={submitting} className={bigButtonClass}>
              {submitting ? 'Recording…' : 'Back this nomination'}
            </Button>
          </Form>
        )}
      </div>
    </VoterScreen>
  );
}
