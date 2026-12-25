import { useState } from 'react';
import { Form, Link, redirect, useNavigation } from 'react-router';
import { Button } from '../../components/ui/button';
import { HumanCheck, useRetryKey } from '../../components/voter/human-check';
import { bigButtonClass, inputClass, VoterField, VoterNotice, VoterScreen } from '../../components/voter/voter-screen';
import { api, errorMessage, expectData } from '../../lib/api';
import { longDate, type VoterPurpose, voterJourney } from '../../lib/voter';
import type { Route } from './+types/accredit';

export const meta: Route.MetaFunction = ({ loaderData }) => [
  { title: `${loaderData?.election.title ?? 'Vote'} · Toneflix Ballot` },
];

const purposeOf = (url: URL): VoterPurpose => (url.searchParams.get('for') === 'nominate' ? 'nominate' : 'vote');

export async function clientLoader({ params, request }: Route.ClientLoaderArgs) {
  const url = new URL(request.url);
  const election = await api
    .GET('/public/elections/{election}', {
      params: { path: { election: params.election } },
    })
    .then((result) => expectData(result));

  return {
    election,
    purpose: purposeOf(url),
    next: url.searchParams.get('next'),
  };
}

export async function clientAction({ params, request }: Route.ClientActionArgs) {
  const url = new URL(request.url);
  const form = await request.formData();
  const purpose = purposeOf(url);
  const memberRef = String(form.get('member_ref') ?? '').trim();
  const token = String(form.get('turnstile_token') ?? '');

  const { data, error } = await api.POST('/public/elections/{election}/codes', {
    params: { path: { election: params.election } },
    body: {
      contact: String(form.get('contact') ?? '').trim(),
      purpose,
      ...(memberRef ? { member_ref: memberRef } : {}),
      ...(token ? { turnstile_token: token } : {}),
    },
  });
  if (!data) {
    return { error: errorMessage(error) };
  }

  if (data.needs_id_review || !data.challenge_id) {
    return redirect(`/vote/${params.election}/id-review`);
  }

  voterJourney.saveCode(data, purpose, url.searchParams.get('next'));

  return redirect(`/vote/${params.election}/code/${data.challenge_id}`);
}

export default function Accredit({ loaderData, actionData }: Route.ComponentProps) {
  const { election, purpose } = loaderData;
  const submitting = useNavigation().state === 'submitting';
  const [token, setToken] = useState<string | undefined>();
  const retry = useRetryKey(actionData);
  const open = purpose === 'nominate' ? election.nominations?.open : election.accreditation_open;
  const opens = longDate(purpose === 'nominate' ? (election.nominations?.opens_at ?? null) : election.opens_at);
  const closes = longDate(purpose === 'nominate' ? (election.nominations?.closes_at ?? null) : election.closes_at);

  const [subject, opensVerb, closesVerb] =
    purpose === 'nominate' ? ['Nominations', 'open', 'close'] : ['Voting', 'opens', 'closes'];
  const opening = opens ? `${opensVerb} ${opens} and ` : '';

  return (
    <VoterScreen
      brand
      workspace={election.workspace.name}
      mock={election.mock}
      step={purpose === 'vote' ? 'Step 1 of 3' : undefined}
      title={election.title}
      subtitle={closes ? `${subject} ${opening}${closesVerb} ${closes}` : undefined}
      footer={
        election.id_review &&
        purpose === 'vote' && (
          <p className="text-xs leading-relaxed text-muted">
            No email or phone on file?{' '}
            <Link to={`/vote/${election.id}/id-review`} className="font-medium text-accent-strong underline">
              Ask an umpire to check your ID
            </Link>
            . Your details only confirm you're on the voter list and are never linked to your ballot.
          </p>
        )
      }
    >
      <h2 className="text-lg font-semibold tracking-tight">Confirm it's you</h2>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
        Use the email or phone number your organizers have for you. We'll send a one-time code.
      </p>

      {!open ? (
        <div className="mt-6">
          <VoterNotice>
            {purpose === 'nominate'
              ? 'Nominations are not open for this election right now.'
              : 'Accreditation is not open for this election right now. Check back when voting opens.'}
          </VoterNotice>
        </div>
      ) : (
        <Form method="post" className="mt-6 flex flex-col gap-4">
          {actionData?.error && <VoterNotice>{actionData.error}</VoterNotice>}
          <VoterField label="Email or phone number">
            <input
              name="contact"
              required
              minLength={3}
              autoComplete="email"
              placeholder="you@example.com or 0803…"
              className={inputClass}
            />
          </VoterField>
          {election.identity_check === 'member_number' && (
            <VoterField label="Member number" hint="As it appears on your membership record">
              <input name="member_ref" required className={inputClass} />
            </VoterField>
          )}
          <HumanCheck key={retry} onToken={setToken} />
          <input type="hidden" name="turnstile_token" value={token ?? ''} />
          <Button type="submit" disabled={submitting} className={bigButtonClass}>
            {submitting ? 'Sending…' : 'Send my code'}
          </Button>
        </Form>
      )}
    </VoterScreen>
  );
}
