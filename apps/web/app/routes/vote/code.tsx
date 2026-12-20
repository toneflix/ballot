import { useEffect, useState } from "react";
import {
  Form,
  Link,
  redirect,
  useNavigation,
  useSearchParams,
} from "react-router";
import { Button } from "../../components/ui/button";
import { CodeInput } from "../../components/voter/code-input";
import {
  bigButtonClass,
  VoterNotice,
  VoterScreen,
} from "../../components/voter/voter-screen";
import { api, errorMessage, expectData } from "../../lib/api";
import { type SentCode, safeNext, voterJourney } from "../../lib/voter";
import type { Route } from "./+types/code";

export const meta: Route.MetaFunction = () => [
  { title: "Enter your code · Toneflix Ballot" },
];

const CODE_DIGITS = 6;
const RESEND_AFTER_SECONDS = 60;

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const saved = voterJourney.code(params.challenge);
  if (!saved) {
    throw redirect(`/vote/${params.election}`);
  }

  const election = await api
    .GET("/public/elections/{election}", {
      params: { path: { election: params.election } },
    })
    .then((result) => expectData(result));

  return { election, ...saved };
}

export async function clientAction({
  params,
  request,
}: Route.ClientActionArgs) {
  const form = await request.formData();
  const saved = voterJourney.code(params.challenge);
  if (!saved) {
    return redirect(`/vote/${params.election}`);
  }

  if (form.get("intent") === "resend") {
    const channel =
      form.get("channel") === "sms"
        ? "sms"
        : form.get("channel") === "email"
          ? "email"
          : undefined;
    const { data, error } = await api.POST("/public/codes/{challenge}/resend", {
      params: { path: { challenge: params.challenge } },
      body: channel ? { channel } : {},
    });
    if (!data) {
      return { error: errorMessage(error) };
    }

    const challenge = data.challenge_id ?? params.challenge;
    voterJourney.saveCode(
      { ...data, challenge_id: challenge },
      saved.purpose,
      saved.next,
    );

    return redirect(`/vote/${params.election}/code/${challenge}?resent=1`);
  }

  const { data, error, response } = await api.POST(
    "/public/codes/{challenge}/verify",
    {
      params: { path: { challenge: params.challenge } },
      body: { code: String(form.get("code") ?? "") },
    },
  );
  if (!data) {
    const expired = response.status === 401;

    return {
      error: expired
        ? "This code has expired or was already used. Ask for a new one."
        : errorMessage(error),
    };
  }

  voterJourney.forgetCode(params.challenge);

  return redirect(safeNext(params.election, saved.next, saved.purpose));
}

function useCountdown(seconds: number) {
  const [left, setLeft] = useState(seconds);

  useEffect(() => {
    const timer = setInterval(
      () => setLeft((value) => Math.max(0, value - 1)),
      1000,
    );

    return () => clearInterval(timer);
  }, []);

  return left;
}

const minutesLeft = (expiresAt: string | null) =>
  expiresAt
    ? Math.max(
        1,
        Math.round((new Date(expiresAt).getTime() - Date.now()) / 60000),
      )
    : null;

function Alternative({ option }: { option: SentCode["alternatives"][number] }) {
  return (
    <Form method="post">
      <input type="hidden" name="intent" value="resend" />
      <input type="hidden" name="channel" value={option.channel ?? ""} />
      <button
        type="submit"
        className="text-left text-sm font-medium text-accent-strong hover:underline"
      >
        Send to my {option.channel === "sms" ? "phone" : "email"} on file (
        {option.sent_to})
      </button>
    </Form>
  );
}

export default function Code({
  loaderData,
  actionData,
  params,
}: Route.ComponentProps) {
  const { election, sent, purpose } = loaderData;
  const submitting = useNavigation().state === "submitting";
  const resent = useSearchParams()[0].has("resent");
  const minutes = minutesLeft(sent.expires_at);

  return (
    <VoterScreen
      back={`/vote/${params.election}${purpose === "nominate" ? "?for=nominate" : ""}`}
      step={purpose === "vote" ? "Step 2 of 3" : undefined}
      title={`Enter your ${CODE_DIGITS}-digit code`}
      subtitle={
        <>
          Sent to{" "}
          <strong className="font-semibold text-white">{sent.sent_to}</strong>
          {minutes && ` · expires in ${minutes} min`}
        </>
      }
    >
      <Form method="post" className="flex flex-col gap-5">
        <input type="hidden" name="intent" value="verify" />
        {actionData?.error && <VoterNotice>{actionData.error}</VoterNotice>}
        {resent && !actionData && (
          <VoterNotice tone="accent">A new code is on its way.</VoterNotice>
        )}
        <CodeInput key={params.challenge} length={CODE_DIGITS} name="code" />
        <Button type="submit" disabled={submitting} className={bigButtonClass}>
          {submitting
            ? "Checking…"
            : purpose === "vote"
              ? "Open my ballot"
              : "Continue"}
        </Button>
      </Form>

      <ResendOptions
        key={params.challenge}
        sent={sent}
        electionId={election.id}
        idReview={election.id_review && purpose === "vote"}
      />
    </VoterScreen>
  );
}

function ResendOptions({
  sent,
  electionId,
  idReview,
}: {
  sent: SentCode;
  electionId: string;
  idReview: boolean;
}) {
  const left = useCountdown(RESEND_AFTER_SECONDS);

  return (
    <section className="mt-6 flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-card">
      <h2 className="text-sm font-semibold">Didn't get it?</h2>
      {left > 0 ? (
        <p className="text-sm font-medium text-accent-strong">
          Resend in {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
        </p>
      ) : (
        <Form method="post">
          <input type="hidden" name="intent" value="resend" />
          <button
            type="submit"
            className="text-sm font-medium text-accent-strong hover:underline"
          >
            Resend my code
          </button>
        </Form>
      )}
      {sent.alternatives.map((option) => (
        <Alternative key={option.channel} option={option} />
      ))}
      {idReview && (
        <Link
          to={`/vote/${electionId}/id-review`}
          className="text-sm font-medium text-accent-strong hover:underline"
        >
          Ask an umpire to check my ID
        </Link>
      )}
    </section>
  );
}
