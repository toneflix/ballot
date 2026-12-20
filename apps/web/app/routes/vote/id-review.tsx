import {
  Form,
  Link,
  redirect,
  useNavigation,
  useRevalidator,
} from "react-router";
import { HumanCheck, useRetryKey } from "../../components/voter/human-check";
import {
  VoterField,
  VoterNotice,
  VoterScreen,
  bigButtonClass,
  inputClass,
} from "../../components/voter/voter-screen";
import { api, errorMessage, expectData } from "../../lib/api";

import { Button } from "../../components/ui/button";
import type { Route } from "./+types/id-review";
import { useState } from "react";
import { voterJourney } from "../../lib/voter";

export const meta: Route.MetaFunction = () => [
  { title: "ID check · Toneflix Ballot" },
];

type ReviewState = "none" | "pending" | "rejected";

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const election = await api
    .GET("/public/elections/{election}", {
      params: { path: { election: params.election } },
    })
    .then((result) => expectData(result));

  const token = voterJourney.reviewToken(params.election);
  let review: ReviewState = "none";
  if (token) {
    const { data, response } = await api.POST("/public/id-reviews/claim", {
      body: { token },
    });
    if (data?.status === "approved") {
      voterJourney.forgetReview(params.election);
      throw redirect(`/vote/${params.election}/ballot`);
    }

    review = data?.status ?? (response.status === 401 ? "none" : "pending");
    if (review !== "pending") {
      voterJourney.forgetReview(params.election);
    }
  }

  return { election, review };
}

export async function clientAction({
  params,
  request,
}: Route.ClientActionArgs) {
  const form = await request.formData();
  if (!form.get("turnstile_token")) {
    form.delete("turnstile_token");
  }
  for (const optional of ["member_ref", "contact"]) {
    if (!String(form.get(optional) ?? "").trim()) {
      form.delete(optional);
    }
  }

  const { data, error } = await api.POST(
    "/public/elections/{election}/id-reviews",
    {
      params: { path: { election: params.election } },
      body: form as never,
    },
  );
  if (!data) {
    return { error: errorMessage(error) };
  }

  voterJourney.saveReviewToken(params.election, data.review_token);

  return redirect(`/vote/${params.election}/id-review`);
}

function Waiting() {
  const revalidator = useRevalidator();

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-2xl bg-white p-5 shadow-card">
        <h2 className="text-sm font-semibold">An umpire is checking your ID</h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
          Keep this page open, or come back to it on this device. Once an umpire
          approves you, your ballot opens here.
        </p>
      </div>
      <Button
        variant="secondary"
        onClick={() => revalidator.revalidate()}
        disabled={revalidator.state === "loading"}
        className={bigButtonClass}
      >
        {revalidator.state === "loading" ? "Checking…" : "Check again"}
      </Button>
    </div>
  );
}

export default function IdReview({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { election, review } = loaderData;
  const submitting = useNavigation().state === "submitting";
  const [token, setToken] = useState<string | undefined>();
  const retry = useRetryKey(actionData);

  return (
    <VoterScreen
      back={`/vote/${election.id}`}
      title="Ask an umpire to check your ID"
      subtitle={`${election.title}. Umpires compare your photo ID with the voter list. Only umpires see the photo.`}
    >
      {review === "pending" ? (
        <Waiting />
      ) : !election.id_review ? (
        <VoterNotice>
          This election does not accept ID checks. Use the email or phone your
          organizers hold.
        </VoterNotice>
      ) : (
        <Form
          method="post"
          encType="multipart/form-data"
          className="flex flex-col gap-4"
        >
          {review === "rejected" && (
            <VoterNotice tone="danger">
              An umpire could not match your last request. You can send a new
              one.
            </VoterNotice>
          )}
          {actionData?.error && <VoterNotice>{actionData.error}</VoterNotice>}
          <VoterField label="Full name" hint="As it appears on the voter list">
            <input
              name="full_name"
              required
              minLength={2}
              autoComplete="name"
              className={inputClass}
            />
          </VoterField>
          <VoterField
            label="Member number"
            hint="Optional, helps the umpire find you"
          >
            <input name="member_ref" className={inputClass} />
          </VoterField>
          <VoterField
            label="Email or phone"
            hint="Optional, a contact the umpire can add to your record"
          >
            <input name="contact" className={inputClass} />
          </VoterField>
          <VoterField label="Photo of your ID">
            <input
              type="file"
              name="photo"
              required
              accept="image/jpeg,image/png,image/webp"
              className="rounded-xl bg-white px-4 py-3 text-sm font-normal shadow-card file:mr-3 file:rounded-lg file:border-0 file:bg-canvas file:px-3 file:py-1.5 file:text-sm file:font-semibold"
            />
          </VoterField>
          <HumanCheck key={retry} onToken={setToken} />
          <input type="hidden" name="turnstile_token" value={token ?? ""} />
          <Button
            type="submit"
            disabled={submitting}
            className={bigButtonClass}
          >
            {submitting ? "Sending…" : "Send for review"}
          </Button>
          <Link
            to={`/vote/${election.id}`}
            className="text-center text-sm font-medium text-muted hover:underline"
          >
            Use my email or phone instead
          </Link>
        </Form>
      )}
    </VoterScreen>
  );
}
