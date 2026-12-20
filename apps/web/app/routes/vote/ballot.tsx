import {
  VoterNotice,
  VoterScreen,
  bigButtonClass,
} from "../../components/voter/voter-screen";
import { api, errorMessage, expectData } from "../../lib/api";
import { redirect, useFetcher } from "react-router";

import { Button } from "../../components/ui/button";
import { ChoiceRow } from "../../components/voter/choice-row";
import type { Route } from "./+types/ballot";
import type { Schemas } from "@ballot/api-client";
import { useState } from "react";
import { voterJourney } from "../../lib/voter";

export const meta: Route.MetaFunction = () => [
  { title: "Your ballot · Toneflix Ballot" },
];

type Office = Schemas["BallotOffice"];
type Picks = Record<string, string | null>;

const ABSTAIN = null;

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const result = await api.GET("/public/elections/{election}/ballot", {
    params: { path: { election: params.election } },
  });
  if (result.response.status === 401) {
    throw redirect(`/vote/${params.election}`);
  }

  return expectData(result);
}

export async function clientAction({
  params,
  request,
}: Route.ClientActionArgs) {
  const choices = JSON.parse(
    String((await request.formData()).get("choices") ?? "[]"),
  );
  const { data, error, response } = await api.POST(
    "/public/elections/{election}/ballots",
    {
      params: { path: { election: params.election } },
      body: { choices },
    },
  );
  if (response.status === 401) {
    return redirect(`/vote/${params.election}`);
  }
  if (!data) {
    return { error: errorMessage(error) };
  }

  voterJourney.saveReceipt(params.election, data.receipt);

  return redirect(`/vote/${params.election}/receipt`);
}

const pickedLabel = (office: Office, picks: Picks) => {
  const pick = picks[office.id];
  if (pick === undefined) {
    return "Not chosen";
  }

  return pick === ABSTAIN
    ? "Abstain"
    : (office.candidates.find((candidate) => candidate.id === pick)?.name ??
        "");
};

function OfficeCard({
  office,
  picks,
  onPick,
}: {
  office: Office;
  picks: Picks;
  onPick: (pick: string | null) => void;
}) {
  return (
    <fieldset className="rounded-2xl bg-white p-4 shadow-card">
      <legend className="float-left mb-3 w-full px-1 text-sm font-semibold">
        {office.title}
      </legend>
      <div className="clear-both flex flex-col gap-2">
        {office.candidates.map((candidate) => (
          <ChoiceRow
            key={candidate.id}
            group={office.id}
            name={candidate.name}
            label={candidate.name}
            checked={picks[office.id] === candidate.id}
            onSelect={() => onPick(candidate.id)}
          />
        ))}
        {office.allow_abstain && (
          <ChoiceRow
            group={office.id}
            name="Abstain"
            label="Abstain"
            abstain
            checked={picks[office.id] === ABSTAIN}
            onSelect={() => onPick(ABSTAIN)}
          />
        )}
      </div>
    </fieldset>
  );
}

function Progress({ offices, picks }: { offices: Office[]; picks: Picks }) {
  return (
    <div className="flex gap-1.5" aria-hidden="true">
      {offices.map((office) => (
        <span
          key={office.id}
          className={`h-1 w-5 rounded-full ${office.id in picks ? "bg-accent" : "bg-graphite-300/60"}`}
        />
      ))}
    </div>
  );
}

export default function Ballot({ loaderData }: Route.ComponentProps) {
  const { election, offices, voted } = loaderData;
  const [picks, setPicks] = useState<Picks>({});
  const [reviewing, setReviewing] = useState(false);
  const fetcher = useFetcher<typeof clientAction>();
  const chosen = offices.filter((office) => office.id in picks).length;
  const complete = chosen === offices.length;
  const sending = fetcher.state !== "idle";

  if (voted) {
    return (
      <VoterScreen
        workspace={election.workspace.name}
        title="You have already voted"
        subtitle={election.title}
      >
        <VoterNotice tone="accent">
          Your ballot is in the box. Each voter can vote once, and a cast ballot
          can't be changed.
        </VoterNotice>
      </VoterScreen>
    );
  }

  if (!election.voting_open) {
    return (
      <VoterScreen
        workspace={election.workspace.name}
        title="Voting is not open"
        subtitle={election.title}
      >
        <VoterNotice>
          The ballot opens when voting starts. You're confirmed, so come back
          then.
        </VoterNotice>
      </VoterScreen>
    );
  }

  const submit = () => {
    const choices = offices.map((office) => ({
      office_id: office.id,
      candidate_id: picks[office.id] ?? null,
    }));
    fetcher.submit({ choices: JSON.stringify(choices) }, { method: "post" });
  };

  const bar = (
    <div className="sticky bottom-0 -mx-5 -mb-8 rounded-t-3xl bg-white px-5 pt-4 pb-6 shadow-[0_-8px_24px_rgb(21_21_21/0.06)] sm:-mx-6 sm:px-6">
      {fetcher.data?.error && (
        <div className="mb-3">
          <VoterNotice>{fetcher.data.error}</VoterNotice>
        </div>
      )}
      {reviewing ? (
        <div className="flex gap-2">
          <Button
            variant="soft"
            onClick={() => setReviewing(false)}
            className="h-13 rounded-2xl px-5"
          >
            Change
          </Button>
          <Button
            onClick={submit}
            disabled={sending}
            className="h-13 flex-1 rounded-2xl text-[15px]"
          >
            {sending ? "Casting…" : "Cast my ballot"}
          </Button>
        </div>
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between text-xs font-semibold">
            <span>
              {chosen} of {offices.length} offices chosen
            </span>
            <Progress offices={offices} picks={picks} />
          </div>
          <Button
            onClick={() => setReviewing(true)}
            disabled={!complete}
            className={bigButtonClass}
          >
            Review and submit
          </Button>
        </>
      )}
    </div>
  );

  return (
    <VoterScreen
      workspace={election.workspace.name}
      step="Step 3 of 3"
      title={reviewing ? "Check your choices" : "Your ballot"}
      subtitle={
        reviewing
          ? "Once you cast it, your ballot is final and stored without your name."
          : `${election.title}. Pick one per office${offices.some((office) => office.allow_abstain) ? " or abstain" : ""}. Once you submit, it's final.`
      }
    >
      {reviewing ? (
        <dl className="flex flex-col divide-y divide-canvas rounded-2xl bg-white px-4 shadow-card">
          {offices.map((office) => (
            <div
              key={office.id}
              className="flex items-center justify-between gap-4 py-3.5"
            >
              <dt className="text-[13px] text-muted">{office.title}</dt>
              <dd className="text-right text-sm font-semibold">
                {pickedLabel(office, picks)}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="flex flex-col gap-3">
          {offices.map((office) => (
            <OfficeCard
              key={office.id}
              office={office}
              picks={picks}
              onPick={(pick) =>
                setPicks((current) => ({ ...current, [office.id]: pick }))
              }
            />
          ))}
        </div>
      )}
      <div className="mt-auto pt-6">{bar}</div>
    </VoterScreen>
  );
}
