import { Form, data, useFetcher, useNavigation } from "react-router";
import {
  VoterField,
  VoterNotice,
  VoterScreen,
  bigButtonClass,
  textareaClass,
} from "../../components/voter/voter-screen";
import { api, errorMessage, expectData } from "../../lib/api";

import { Button } from "../../components/ui/button";
import type { Route } from "./+types/respond";
import { useState } from "react";

export const meta: Route.MetaFunction = () => [
  { title: "Your nomination · Toneflix Ballot" },
];

const STATEMENT_WORDS = 300;

const tokenFrom = (request: Request) =>
  new URL(request.url).searchParams.get("token") ?? "";

export async function clientLoader({
  params,
  request,
}: Route.ClientLoaderArgs) {
  const token = tokenFrom(request);
  if (!token) {
    throw data("Not found", { status: 404 });
  }

  const [election, nomination] = await Promise.all([
    api
      .GET("/public/elections/{election}", {
        params: { path: { election: params.election } },
      })
      .then((result) => expectData(result)),
    api
      .POST("/public/nomination-invitations/view", { body: { token } })
      .then((result) => expectData(result)),
  ]);
  if (nomination.election_id !== election.id) {
    throw data("Not found", { status: 404 });
  }

  return { election, nomination, token };
}

export async function clientAction({ request }: Route.ClientActionArgs) {
  const form = await request.formData();
  const token = tokenFrom(request);

  if (form.get("intent") === "photo") {
    form.set("token", token);
    form.delete("intent");
    const { error, response } = await api.POST(
      "/public/nomination-invitations/photo",
      { body: form as never },
    );

    return {
      error: response.ok ? null : errorMessage(error),
      photo: response.ok,
    };
  }

  const statement = String(form.get("statement") ?? "").trim();
  const { error, response } = await api.POST(
    "/public/nomination-invitations/answer",
    {
      body: {
        token,
        accept: form.get("intent") === "accept",
        ...(statement ? { statement } : {}),
      },
    },
  );

  return { error: response.ok ? null : errorMessage(error), photo: false };
}

function PhotoPicker() {
  const fetcher = useFetcher<typeof clientAction>();
  const [preview, setPreview] = useState<string | null>(null);

  return (
    <fetcher.Form
      method="post"
      encType="multipart/form-data"
      className="flex flex-col gap-2"
    >
      <span className="text-[13px] font-semibold">Your photo</span>
      <div className="flex items-center gap-4">
        <span className="grid size-18 shrink-0 place-items-center overflow-hidden rounded-full bg-accent-tint text-accent-strong">
          {preview ? (
            <img
              src={preview}
              alt="You, as voters will see you"
              className="size-full object-cover"
            />
          ) : (
            <svg
              viewBox="0 0 20 20"
              className="size-6"
              fill="none"
              aria-hidden="true"
            >
              <circle
                cx="10"
                cy="7"
                r="3.2"
                stroke="currentColor"
                strokeWidth="1.6"
              />
              <path
                d="M4 17c.8-3 3.2-4.5 6-4.5s5.2 1.5 6 4.5"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          )}
        </span>
        <label className="inline-flex h-11 cursor-pointer items-center rounded-xl bg-white px-4 text-sm font-semibold shadow-card hover:bg-canvas">
          {fetcher.state !== "idle"
            ? "Uploading…"
            : preview
              ? "Change photo"
              : "Upload photo"}
          <input
            type="file"
            name="photo"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) {
                return;
              }

              setPreview((current) => {
                if (current) {
                  URL.revokeObjectURL(current);
                }

                return URL.createObjectURL(file);
              });
              const form = new FormData();
              form.set("intent", "photo");
              form.set("photo", file);
              fetcher.submit(form, {
                method: "post",
                encType: "multipart/form-data",
              });
            }}
          />
        </label>
      </div>
      {fetcher.data?.error && <VoterNotice>{fetcher.data.error}</VoterNotice>}
    </fetcher.Form>
  );
}

export default function Respond({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { election, nomination } = loaderData;
  const submitting = useNavigation().state === "submitting";
  const [words, setWords] = useState(0);
  const answered =
    nomination.accepted || nomination.stage.stage === "withdrawn";

  return (
    <VoterScreen
      workspace={election.workspace.name}
      title={`You've been nominated for ${nomination.office.title}`}
      subtitle={election.title}
    >
      <div className="flex flex-col gap-5">
        <section className="rounded-2xl bg-white p-5 shadow-card">
          <p className="text-[11px] font-semibold tracking-wider text-muted uppercase">
            Why they nominated you
          </p>
          <p className="mt-2 text-[15px] leading-relaxed">
            "{nomination.reason}"
          </p>
          <p className="mt-3 flex items-center gap-2 text-xs text-muted">
            <span className="size-1.5 rounded-full bg-accent" />
            Nominated by {nomination.nominator_name} · seconded by{" "}
            {nomination.seconds} {nomination.seconds === 1 ? "voter" : "voters"}
          </p>
        </section>

        {actionData?.error && <VoterNotice>{actionData.error}</VoterNotice>}

        {answered ? (
          <VoterNotice tone="accent">
            {nomination.accepted
              ? "You accepted this nomination. Organizers review it once it has all its seconders."
              : "You declined this nomination."}
          </VoterNotice>
        ) : (
          <>
            <PhotoPicker />
            <Form method="post" className="flex flex-col gap-5">
              <VoterField
                label="Your statement"
                hint={`Tell voters why you are standing. Up to ${STATEMENT_WORDS} words.`}
              >
                <textarea
                  name="statement"
                  maxLength={3000}
                  onChange={(event) =>
                    setWords(
                      event.target.value.trim().split(/\s+/).filter(Boolean)
                        .length,
                    )
                  }
                  className={`${textareaClass} min-h-36`}
                />
              </VoterField>
              {words > STATEMENT_WORDS && (
                <VoterNotice>
                  Your statement is {words} words. Keep it to {STATEMENT_WORDS}.
                </VoterNotice>
              )}
              <Button
                type="submit"
                name="intent"
                value="accept"
                disabled={submitting || words > STATEMENT_WORDS}
                className={bigButtonClass}
              >
                Accept nomination
              </Button>
              <button
                type="submit"
                name="intent"
                value="decline"
                disabled={submitting}
                className="text-sm font-semibold text-graphite-500 hover:text-ink"
              >
                Decline
              </button>
            </Form>
          </>
        )}
      </div>
    </VoterScreen>
  );
}
