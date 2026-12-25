import type { Schemas } from '@ballot/api-client';
import { useEffect, useRef, useState } from 'react';
import { Form, redirect, useNavigation } from 'react-router';
import { Button } from '../../components/ui/button';
import { Spinner } from '../../components/ui/spinner';
import { HumanCheck, humanCheckEnabled, useRetryKey } from '../../components/voter/human-check';
import {
  bigButtonClass,
  inputClass,
  textareaClass,
  VoterField,
  VoterNotice,
  VoterScreen,
} from '../../components/voter/voter-screen';
import { api, errorMessage, expectPublic } from '../../lib/api';
import { initials } from '../../lib/format';
import { longDate } from '../../lib/voter';
import type { Route } from './+types/nominate';

export const meta: Route.MetaFunction = () => [{ title: 'Nominate a candidate · Toneflix Ballot' }];

type Match = Schemas['NomineeMatches']['items'][number];

const SEARCH_DELAY_MS = 250;

const confirmPath = (electionId: string) =>
  `/vote/${electionId}?for=nominate&next=${encodeURIComponent(`/vote/${electionId}/nominate`)}`;

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const election = await api
    .GET('/public/elections/{election}', {
      params: { path: { election: params.election } },
    })
    .then((result) => expectPublic(result));
  const result = await api.GET('/public/elections/{election}/nomination-form', {
    params: { path: { election: params.election } },
  });
  if (result.response.status === 401) {
    throw redirect(confirmPath(params.election));
  }
  if (result.response.status === 403) {
    return { election, form: null, closed: errorMessage(result.error) };
  }

  return { election, form: expectPublic(result), closed: null };
}

export async function clientAction({ params, request }: Route.ClientActionArgs) {
  const form = await request.formData();
  const field = (name: string) => String(form.get(name) ?? '').trim();

  const { data, error, response } = await api.POST('/public/elections/{election}/nominations', {
    params: { path: { election: params.election } },
    body: {
      office_id: field('office_id'),
      nominee_member_id: field('nominee_member_id'),
      reason: field('reason'),
      ...(field('nominator_name') ? { nominator_name: field('nominator_name') } : {}),
      ...(field('turnstile_token') ? { turnstile_token: field('turnstile_token') } : {}),
    },
  });
  if (response.status === 401) {
    return redirect(confirmPath(params.election));
  }
  if (!data) {
    return { error: errorMessage(error) };
  }

  return redirect(`/vote/${params.election}/nominations/${data.id}?new=1`);
}

/**
 * Looks up listed voters by name as the nominator types. `takeToken` hands over a bot-check token,
 * if one is needed, and spends it so it is never sent twice.
 */
function useNomineeSearch(electionId: string, query: string, takeToken: () => string | undefined | false) {
  const [matches, setMatches] = useState<Match[]>([]);
  const [searching, setSearching] = useState(false);
  const take = useRef(takeToken);
  take.current = takeToken;

  useEffect(() => {
    if (query.trim().length < 2) {
      setMatches([]);

      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      const token = take.current();
      if (token === false) {
        return;
      }

      setSearching(true);
      const { data } = await api
        .GET('/public/elections/{election}/nominees', {
          params: {
            path: { election: electionId },
            query: { q: query, ...(token ? { turnstile_token: token } : {}) },
          },
        })
        .catch(() => ({ data: undefined }));
      if (active) {
        setSearching(false);
        setMatches(data?.items ?? []);
      }
    }, SEARCH_DELAY_MS);

    return () => {
      active = false;
      clearTimeout(timer);
      setSearching(false);
    };
  }, [electionId, query]);

  return { matches, searching };
}

function OfficeChips({ offices }: { offices: { id: string; title: string }[] }) {
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] font-semibold">Office</legend>
      <div className="flex flex-wrap gap-2">
        {offices.map((office, index) => (
          <label key={office.id} className="cursor-pointer">
            <input
              type="radio"
              name="office_id"
              value={office.id}
              defaultChecked={index === 0}
              required
              className="peer sr-only"
            />
            <span className="inline-flex h-11 items-center rounded-full bg-white px-4 text-sm font-semibold shadow-card peer-checked:bg-graphite-950 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
              {office.title}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function NomineePicker({ electionId, takeToken }: { electionId: string; takeToken: () => string | undefined | false }) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Match | null>(null);
  const { matches, searching } = useNomineeSearch(electionId, picked ? '' : query, takeToken);

  return (
    <VoterField label="Who are you nominating?">
      <input type="hidden" name="nominee_member_id" value={picked?.member_id ?? ''} />
      <input
        value={picked ? picked.full_name : query}
        onChange={(event) => {
          setPicked(null);
          setQuery(event.target.value);
        }}
        placeholder="Start typing a name"
        autoComplete="off"
        className={inputClass}
      />
      {searching && (
        <span role="status" className="flex items-center gap-2 text-xs font-normal text-muted">
          <Spinner className="size-3" />
          Looking…
        </span>
      )}
      {!picked && matches.length > 0 && (
        <ul className="overflow-hidden rounded-xl bg-white font-normal shadow-card">
          {matches.map((match) => (
            <li key={match.member_id}>
              <button
                type="button"
                onClick={() => setPicked(match)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-accent-tint"
              >
                <span className="grid size-8 place-items-center rounded-full bg-graphite-300/50 text-[11px] font-semibold">
                  {initials(match.full_name)}
                </span>
                <span>
                  <span className="block text-sm font-medium">{match.full_name}</span>
                  <span className="block text-xs text-muted">On the voter list</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </VoterField>
  );
}

export default function Nominate({ loaderData, actionData }: Route.ComponentProps) {
  const { election, form, closed } = loaderData;
  const submitting = useNavigation().state === 'submitting';
  const [token, setToken] = useState<string | undefined>();
  const [round, setRound] = useState(0);
  const needsToken = humanCheckEnabled && form?.nominator === null;
  const retry = useRetryKey(actionData);

  const takeToken = () => {
    if (!needsToken) {
      return undefined;
    }
    if (!token) {
      return false;
    }

    setToken(undefined);
    setRound((value) => value + 1);

    return token;
  };
  const seconders = election.nominations?.seconders_required ?? 0;
  const closes = longDate(election.nominations?.closes_at ?? null);

  return (
    <VoterScreen
      workspace={election.workspace.name}
      mock={election.mock}
      title="Nominate a candidate"
      subtitle={`${election.title}${closes ? ` · nominations close ${closes}` : ''}`}
    >
      {!form ? (
        <VoterNotice>{closed}</VoterNotice>
      ) : (
        <Form method="post" className="flex flex-col gap-5">
          {form.nominator && (
            <p className="flex items-center gap-3 rounded-xl bg-white px-4 py-3 text-[13px] shadow-card">
              <span className="grid size-5 place-items-center rounded-full bg-graphite-950 text-white">
                <svg viewBox="0 0 16 16" className="size-3" fill="none" aria-hidden="true">
                  <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                </svg>
              </span>
              Confirmed as {form.nominator.name}
            </p>
          )}
          {actionData?.error && <VoterNotice>{actionData.error}</VoterNotice>}
          <OfficeChips offices={form.offices} />
          <NomineePicker electionId={election.id} takeToken={takeToken} />
          {!form.nominator && (
            <VoterField label="Your name" hint="The organizers and the person you nominate will see this">
              <input name="nominator_name" required autoComplete="name" className={inputClass} />
            </VoterField>
          )}
          <VoterField label="Why this person?" hint="The organizers and the person you nominate will see this">
            <textarea name="reason" required minLength={3} maxLength={2000} className={textareaClass} />
          </VoterField>
          {needsToken && <HumanCheck key={`${round}-${retry}`} onToken={setToken} />}
          <input type="hidden" name="turnstile_token" value={token ?? ''} />
          <p className="text-[13px] leading-relaxed text-muted">
            Next,{' '}
            {seconders > 0
              ? `${seconders} other ${seconders === 1 ? 'voter needs' : 'voters need'} to back it, using a link we'll give you, and `
              : ''}
            the person you nominate has to say yes.
          </p>
          <Button type="submit" disabled={submitting} className={bigButtonClass}>
            {submitting ? 'Sending…' : 'Send nomination'}
          </Button>
        </Form>
      )}
    </VoterScreen>
  );
}
