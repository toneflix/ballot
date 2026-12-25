import type { Schemas } from '@ballot/api-client';
import { useState } from 'react';
import { Form, Link } from 'react-router';
import { dateTime } from '../../lib/format';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { FormMessage } from '../ui/form';

type Election = Schemas['ElectionSummary'];
type StageAhead = Schemas['StagesAhead']['stages'][number];
type Blocker = StageAhead['blockers'][number];

const STAGE_COPY: Record<StageAhead['stage'], { title: string; about: string; button: string; confirm: string }> = {
  nomination: {
    title: 'Nominations',
    about: 'Optional. People put names forward.',
    button: 'Open nominations',
    confirm: "The election leaves draft, and it can't go back.",
  },
  accreditation: {
    title: 'Check-in',
    about: "Voters confirm it's them.",
    button: 'Open check-in',
    confirm: "After this, the voter list can't be changed.",
  },
  open: {
    title: 'Voting',
    about: 'Voters cast their ballots.',
    button: 'Open voting',
    confirm: "People can vote right away. After this, the ballot and voter list can't be changed.",
  },
};

/** The election tab where each blocker is fixed. The ballot itself is on the index tab. */
const FIX_TABS: Record<Blocker['code'], string | null> = {
  nominations_not_set_up: 'nominations',
  nominations_closed: null,
  nominations_not_closed: 'nominations',
  no_voters: 'voters',
  no_offices: null,
  offices_without_candidates: null,
  too_few_umpires: 'roles',
  closing_time_passed: 'settings',
};

/** Says when voting opens by itself, if it will. */
function openingNote(election: Election): string {
  if (!election.opens_at) {
    return "No opening time is set, so you'll open it yourself.";
  }

  const time = dateTime(election.opens_at);
  if (election.status === 'draft') {
    return `Planned for ${time}. It won't open by itself while the election is a draft.`;
  }

  return new Date(election.opens_at) > new Date()
    ? `Opens by itself on ${time} if nothing is missing.`
    : `Was due on ${time}. It opens by itself once nothing is missing.`;
}

function confirmText(election: Election, stage: StageAhead['stage']): string {
  const { confirm } = STAGE_COPY[stage];
  const early = stage === 'open' && election.opens_at && new Date(election.opens_at) > new Date();

  return early ? `This is earlier than planned (${dateTime(election.opens_at ?? '')}). ${confirm}` : confirm;
}

function StageStep({ election, ahead, base }: { election: Election; ahead: StageAhead; base: string }) {
  const [confirming, setConfirming] = useState(false);
  const { stage, blockers } = ahead;
  const copy = STAGE_COPY[stage];
  const ready = blockers.length === 0;

  return (
    <li className="flex flex-col rounded-xl bg-canvas p-4 text-[13px]">
      <h3 className="font-semibold">{copy.title}</h3>
      <p className="mt-1 text-muted">{copy.about}</p>
      {stage === 'open' && <p className="mt-1 text-muted">{openingNote(election)}</p>}

      {!ready && (
        <ul className="mt-3 flex list-disc flex-col gap-1 pl-4">
          {blockers.map((blocker) => (
            <li key={blocker.code}>
              {FIX_TABS[blocker.code] ? (
                <Link
                  to={`${base}/${FIX_TABS[blocker.code]}`}
                  className="underline decoration-graphite-300 underline-offset-2 hover:text-accent-strong"
                >
                  {blocker.message}
                </Link>
              ) : (
                blocker.message
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-auto pt-4">
        {ready && confirming ? (
          <Form method="post">
            <input type="hidden" name="intent" value="open_stage" />
            <input type="hidden" name="stage" value={stage} />
            <p className="mb-3">{confirmText(election, stage)}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit">{copy.button}</Button>
              <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>
                Not yet
              </Button>
            </div>
          </Form>
        ) : (
          <Button type="button" variant="secondary" disabled={!ready} onClick={() => setConfirming(true)}>
            {copy.button}
          </Button>
        )}
      </div>
    </li>
  );
}

/** The stages still ahead, what each one is missing, and the buttons that open them. */
export function ElectionStages({
  election,
  stages,
  base,
  error,
}: {
  election: Election;
  stages: StageAhead[];
  base: string;
  error: string | null;
}) {
  return (
    <Card>
      <CardHeader title="What's next" />
      <div className="px-5 pb-5">
        <ol className="grid gap-3 md:auto-cols-fr md:grid-flow-col">
          {stages.map((ahead) => (
            <StageStep key={ahead.stage} election={election} ahead={ahead} base={base} />
          ))}
        </ol>
        {error && (
          <div className="mt-3">
            <FormMessage>{error}</FormMessage>
          </div>
        )}
      </div>
    </Card>
  );
}
