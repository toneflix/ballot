import { API_BASE, api, errorMessage, expectData } from "../../lib/api";
import { Card, CardHeader } from "../../components/ui/card";
import { Form, Link, useNavigation, useSearchParams } from "react-router";

import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { PageHeader } from "../../components/ui/page-header";
import type { Route } from "./+types/umpire";
import type { Schemas } from "@ballot/api-client";

export const meta: Route.MetaFunction = () => [
  { title: "Umpire console · Toneflix Ballot" },
];

const ROSTER_PAGE = 25;
const REVIEW_PAGE = 20;

const METHOD_LABELS: Record<string, string> = {
  email_code: "Email code",
  sms_code: "SMS code",
  id_review: "Umpire review",
};

/** A section the user's role may not cover: a 403 hides it instead of failing the page. */
async function optional<T>(
  request: Promise<{ data?: T; response: Response }>,
): Promise<T | null> {
  const result = await request;

  return result.response.status === 403 ? null : expectData(result);
}

export async function clientLoader({
  params,
  request,
}: Route.ClientLoaderArgs) {
  const search = new URL(request.url).searchParams;
  const path = { path: { election: params.election } };

  const [election, overview, reviews, roster] = await Promise.all([
    api
      .GET("/public/elections/{election}", { params: path })
      .then((result) => expectData(result)),
    api
      .GET("/elections/{election}/accreditation/overview", { params: path })
      .then((result) => expectData(result)),
    optional(
      api.GET("/elections/{election}/id-reviews", {
        params: { ...path, query: { status: "pending", limit: REVIEW_PAGE } },
      }),
    ),
    optional(
      api.GET("/elections/{election}/roster", {
        params: {
          ...path,
          query: {
            limit: ROSTER_PAGE,
            cursor: search.get("cursor") ?? undefined,
            q: search.get("q") || undefined,
          },
        },
      }),
    ),
  ]);

  return { election, overview, reviews, roster };
}

export async function clientAction({
  params,
  request,
}: Route.ClientActionArgs) {
  const form = await request.formData();
  const note = String(form.get("note") ?? "").trim();

  const { error, response } = await api.POST(
    "/elections/{election}/id-reviews/{review}/decision",
    {
      params: {
        path: { election: params.election, review: String(form.get("review")) },
      },
      body: {
        approve: form.get("intent") === "approve",
        ...(note ? { note } : {}),
      },
    },
  );

  return { error: response.ok ? null : errorMessage(error) };
}

function Stat({
  label,
  value,
  of,
  tone,
}: {
  label: string;
  value: number;
  of?: number;
  tone?: "accent";
}) {
  return (
    <Card className={`p-5 ${tone === "accent" ? "bg-accent-tint" : ""}`}>
      <p
        className={`text-xs ${tone === "accent" ? "text-accent-strong" : "text-muted"}`}
      >
        {label}
      </p>
      <p
        className={`mt-2 text-3xl font-semibold tracking-tight ${tone === "accent" ? "text-accent-strong" : ""}`}
      >
        {value.toLocaleString()}
        {of !== undefined && (
          <span className="ml-1.5 text-sm font-normal text-muted">
            of {of.toLocaleString()}
          </span>
        )}
      </p>
    </Card>
  );
}

function ReviewCard({
  electionId,
  reviews,
  waiting,
  error,
}: {
  electionId: string;
  reviews: Schemas["IdReview"][];
  waiting: number;
  error: string | null;
}) {
  const submitting = useNavigation().state === "submitting";
  const review = reviews[0];

  return (
    <Card>
      <CardHeader
        title="ID review"
        action={
          review && (
            <span className="text-xs text-muted">
              1 of {Math.max(waiting, reviews.length)}
            </span>
          )
        }
      />
      {!review ? (
        <p className="px-5 pb-6 text-sm text-muted">
          No one is waiting for an ID check.
        </p>
      ) : (
        <div className="grid gap-5 px-5 pb-5 sm:grid-cols-[180px_1fr]">
          <a
            href={`${API_BASE}/elections/${electionId}/id-reviews/${review.id}/photo`}
            target="_blank"
            rel="noreferrer"
            className="grid aspect-[4/5] place-items-center overflow-hidden rounded-xl bg-canvas text-xs text-muted"
          >
            <img
              src={`${API_BASE}/elections/${electionId}/id-reviews/${review.id}/photo`}
              alt={`ID uploaded by ${review.full_name}`}
              className="size-full object-cover"
            />
          </a>
          <Form key={review.id} method="post" className="flex flex-col gap-3">
            <input type="hidden" name="review" value={review.id} />
            <div>
              <h3 className="text-base font-semibold">{review.full_name}</h3>
              <p className="mt-1 text-[13px] text-muted">
                {review.member_ref
                  ? `Member number ${review.member_ref}`
                  : "No member number given"}
                {review.contact && ` · ${review.contact}`}
              </p>
            </div>
            {review.match ? (
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="accent">
                  On the list as {review.match.full_name}
                </Badge>
                {!review.match.has_email && !review.match.has_phone && (
                  <Badge tone="warn">No email or phone on file</Badge>
                )}
              </div>
            ) : (
              <Badge tone="warn">No match on the voter list</Badge>
            )}
            {error && (
              <p className="rounded-xl bg-warn-bg px-3 py-2 text-[13px] text-warn-fg">
                {error}
              </p>
            )}
            <label className="flex flex-col gap-1.5 text-xs text-muted">
              Note for the audit log
              <textarea
                name="note"
                maxLength={500}
                className="min-h-20 rounded-xl bg-canvas px-3 py-2 text-sm text-ink outline-none ring-accent/40 focus:ring-2"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="submit"
                name="intent"
                value="approve"
                disabled={submitting || !review.match}
              >
                Approve
              </Button>
              <Button
                type="submit"
                name="intent"
                value="reject"
                variant="soft"
                disabled={submitting}
                className="bg-canvas text-[#A1262B] shadow-none"
              >
                Reject
              </Button>
            </div>
          </Form>
        </div>
      )}
    </Card>
  );
}

function WhoVoted({ roster }: { roster: Schemas["RosterPage"] }) {
  const [params] = useSearchParams();
  const next = new URLSearchParams(params);
  if (roster.next_cursor) {
    next.set("cursor", roster.next_cursor);
  }

  return (
    <Card>
      <header className="px-5 pt-5 pb-3">
        <h2 className="text-sm font-semibold">Who has voted</h2>
        <p className="mt-0.5 text-xs text-muted">
          Only the day is recorded, never the time
        </p>
        <Form method="get" className="mt-3">
          <input
            name="q"
            defaultValue={params.get("q") ?? ""}
            placeholder="Search voters"
            className="h-9 w-full max-w-60 rounded-lg bg-canvas px-3 text-sm outline-none ring-accent/40 focus:ring-2"
          />
        </Form>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="text-xs text-muted">
            <tr className="border-y border-canvas">
              <th className="px-5 py-2.5 font-normal">Voter</th>
              <th className="px-3 py-2.5 font-normal">Verified by</th>
              <th className="px-5 py-2.5 font-normal">Voted</th>
            </tr>
          </thead>
          <tbody>
            {roster.items.map((entry) => (
              <tr
                key={entry.id}
                className="border-b border-canvas last:border-0"
              >
                <td className="px-5 py-3">{entry.full_name}</td>
                <td className="px-3 py-3 text-muted">
                  {entry.accreditation_method
                    ? METHOD_LABELS[entry.accreditation_method]
                    : "Not yet"}
                </td>
                <td className="px-5 py-3 text-muted">
                  {entry.voted_on ?? "Not yet"}
                </td>
              </tr>
            ))}
            {roster.items.length === 0 && (
              <tr>
                <td colSpan={3} className="px-5 py-6 text-center text-muted">
                  No voters match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <footer className="flex justify-end px-5 py-3 text-xs">
        {roster.next_cursor && (
          <Link
            to={`?${next}`}
            className="font-medium text-accent-strong hover:underline"
          >
            Next page
          </Link>
        )}
      </footer>
    </Card>
  );
}

export default function Umpire({
  loaderData,
  actionData,
  params,
}: Route.ComponentProps) {
  const { election, overview, reviews, roster } = loaderData;

  return (
    <>
      <PageHeader
        eyebrow={`${election.title} · Umpire console`}
        title="Umpire console"
        actions={
          roster && (
            <p className="flex max-w-sm items-start gap-2.5 rounded-xl bg-graphite-950 px-4 py-3 text-xs leading-relaxed text-white">
              <svg
                viewBox="0 0 20 20"
                className="mt-0.5 size-4 shrink-0 text-accent"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M10 2.5l6 2.2v4.6c0 3.9-2.6 6.6-6 8.2-3.4-1.6-6-4.3-6-8.2V4.7l6-2.2z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                />
              </svg>
              You can see who has voted. Nobody, umpires included, can see how
              anyone voted.
            </p>
          )
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Voted" value={overview.voted} of={overview.listed} />
        <Stat
          label="Accredited, not yet voted"
          value={Math.max(0, overview.accredited - overview.voted)}
        />
        <Stat
          label="ID reviews waiting"
          value={overview.pending_reviews}
          tone="accent"
        />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {reviews && (
          <ReviewCard
            electionId={params.election}
            reviews={reviews.items}
            waiting={overview.pending_reviews}
            error={actionData?.error ?? null}
          />
        )}
        {roster && <WhoVoted roster={roster} />}
      </div>
    </>
  );
}
