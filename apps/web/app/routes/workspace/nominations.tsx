import { Form, Link, useNavigation, useSearchParams } from "react-router";
import { api, errorMessage, expectData } from "../../lib/api";

import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { PageHeader } from "../../components/ui/page-header";
import type { Route } from "./+types/nominations";
import type { Schemas } from "@ballot/api-client";
import { shortDate } from "../../lib/format";
import { stageLabel } from "../../lib/nominations";
import { useState } from "react";

export const meta: Route.MetaFunction = () => [
  { title: "Nominations · Toneflix Ballot" },
];

const PAGE_SIZE = 50;

type Settings = NonNullable<Schemas["NominationSettingsView"]["settings"]>;
type Nomination = Schemas["Nomination"];

const WHO_LABELS: Record<Settings["who"], string> = {
  listed_voters: "Listed voters, confirmed by code",
  accredited_voters: "Accredited voters only",
  anyone: "Anyone with the link",
};

export async function clientLoader({
  params,
  request,
}: Route.ClientLoaderArgs) {
  const search = new URL(request.url).searchParams;
  const path = { path: { election: params.election } };

  const [election, { settings }] = await Promise.all([
    api
      .GET("/public/elections/{election}", { params: path })
      .then((result) => expectData(result)),
    api
      .GET("/elections/{election}/nomination-settings", { params: path })
      .then((result) => expectData(result)),
  ]);
  if (!settings) {
    return { election, settings, summary: null, page: null, office: null };
  }

  const summary = await api
    .GET("/elections/{election}/nominations/summary", { params: path })
    .then((result) => expectData(result));
  const office = search.get("office") ?? summary.offices[0]?.id ?? null;
  const page = office
    ? await api
        .GET("/elections/{election}/nominations", {
          params: {
            ...path,
            query: {
              office,
              limit: PAGE_SIZE,
              cursor: search.get("cursor") ?? undefined,
            },
          },
        })
        .then((result) => expectData(result))
    : null;

  return { election, settings, summary, page, office };
}

/** datetime-local values carry no zone, so they are read as the organizer's local time. */
const fromLocal = (value: FormDataEntryValue | null) =>
  value ? new Date(String(value)).toISOString() : null;

const toLocal = (iso: string | null) => {
  if (!iso) {
    return "";
  }

  const date = new Date(iso);

  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};

export async function clientAction({
  params,
  request,
}: Route.ClientActionArgs) {
  const form = await request.formData();
  const intent = form.get("intent");
  const path = { path: { election: params.election } };

  if (intent === "rules") {
    const { error, response } = await api.PUT(
      "/elections/{election}/nomination-settings",
      {
        params: path,
        body: {
          who: String(form.get("who")) as Settings["who"],
          seconders_required: Number(form.get("seconders_required")),
          per_person_per_office: Number(form.get("per_person_per_office")),
          allow_self: form.has("allow_self"),
          show_public: form.has("show_public"),
          opens_at: fromLocal(form.get("opens_at")),
          closes_at: fromLocal(form.get("closes_at")),
        },
      },
    );

    return {
      error: response.ok ? null : errorMessage(error),
      notice: response.ok ? "Rules saved." : null,
    };
  }

  if (intent === "close") {
    const { data, error } = await api.POST(
      "/elections/{election}/nominations/close",
      { params: path },
    );

    return {
      error: data ? null : errorMessage(error),
      notice: data
        ? `Nominations closed. ${data.candidates_added} candidates added to the ballot.${data.skipped
            .map((item) => ` Skipped one nominee: ${item.reason}`)
            .join("")}`
        : null,
    };
  }

  const note = String(form.get("note") ?? "").trim();
  const { error, response } = await api.POST(
    "/elections/{election}/nominations/{nomination}/decision",
    {
      params: {
        path: {
          election: params.election,
          nomination: String(form.get("nomination")),
        },
      },
      body: { approve: intent === "approve", ...(note ? { note } : {}) },
    },
  );

  return { error: response.ok ? null : errorMessage(error), notice: null };
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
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
        {value}
      </p>
    </Card>
  );
}

function StatusCell({ nomination }: { nomination: Nomination }) {
  const { stage } = nomination.stage;

  if (stage === "ready_for_review") {
    return (
      <Form method="post" className="flex flex-col items-start gap-1">
        <input type="hidden" name="nomination" value={nomination.id} />
        <Badge tone="accent">Ready for review</Badge>
        <span className="flex gap-1 text-xs">
          <button
            type="submit"
            name="intent"
            value="approve"
            className="text-accent-strong underline"
          >
            Approve
          </button>
          ·
          <button
            type="submit"
            name="intent"
            value="reject"
            className="text-accent-strong underline"
          >
            Reject
          </button>
        </span>
      </Form>
    );
  }
  if (stage === "approved") {
    return (
      <span className="inline-flex rounded-full bg-graphite-950 px-2 py-0.5 text-[11px] font-medium text-white">
        Approved
      </span>
    );
  }
  if (stage === "rejected") {
    return (
      <span className="inline-flex rounded-md bg-[#FDECEC] px-2 py-0.5 text-[11px] font-medium text-[#A1262B]">
        Rejected
        {nomination.decision_note ? `: ${nomination.decision_note}` : ""}
      </span>
    );
  }

  return <Badge>{stageLabel(nomination.stage)}</Badge>;
}

function Board({
  summary,
  page,
  office,
}: {
  summary: Schemas["NominationCounts"];
  page: Schemas["NominationPage"] | null;
  office: string | null;
}) {
  const [params] = useSearchParams();
  const current = summary.offices.find((item) => item.id === office);
  const next = new URLSearchParams(params);
  if (page?.next_cursor) {
    next.set("cursor", page.next_cursor);
  }

  return (
    <Card className="overflow-hidden">
      <header className="px-5 pt-5 pb-4">
        <h2 className="text-base font-semibold">
          {current?.title ?? "Offices"}
          {page &&
            ` · ${page.items.length}${page.next_cursor ? "+" : ""} nominations`}
        </h2>
        <nav className="mt-3 inline-flex flex-wrap gap-1 rounded-xl bg-canvas p-1">
          {summary.offices.map((item) => (
            <Link
              key={item.id}
              to={`?office=${item.id}`}
              className={`rounded-lg px-3 py-1.5 text-[13px] ${
                item.id === office
                  ? "bg-white font-semibold shadow-card"
                  : "text-muted hover:text-ink"
              }`}
            >
              {item.title}
            </Link>
          ))}
        </nav>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-canvas/60 text-xs text-muted">
            <tr>
              <th className="px-5 py-2.5 font-normal">Nominee</th>
              <th className="px-3 py-2.5 font-normal">Nominated by</th>
              <th className="px-3 py-2.5 font-normal">Seconders</th>
              <th className="px-5 py-2.5 font-normal">Status</th>
            </tr>
          </thead>
          <tbody>
            {page?.items.map((nomination) => (
              <tr
                key={nomination.id}
                className="border-b border-canvas last:border-0"
              >
                <td className="px-5 py-4 font-semibold">
                  {nomination.nominee_name}
                </td>
                <td className="px-3 py-4">{nomination.nominator_name}</td>
                <td className="px-3 py-4">
                  {nomination.seconds} of {nomination.seconders_required}
                </td>
                <td className="px-5 py-4">
                  <StatusCell nomination={nomination} />
                </td>
              </tr>
            ))}
            {(!page || page.items.length === 0) && (
              <tr>
                <td colSpan={4} className="px-5 py-8 text-center text-muted">
                  No nominations for this office yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {page?.next_cursor && (
        <footer className="flex justify-end px-5 py-3 text-xs">
          <Link
            to={`?${next}`}
            className="font-medium text-accent-strong hover:underline"
          >
            Next page
          </Link>
        </footer>
      )}
    </Card>
  );
}

function Toggle({
  name,
  label,
  defaultChecked,
  disabled,
}: {
  name: string;
  label: string;
  defaultChecked: boolean;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-center justify-between gap-4 py-2 text-sm">
      {label}
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        disabled={disabled}
        className="size-4.5 accent-accent-strong"
      />
    </label>
  );
}

function Rules({
  settings,
  locked,
}: {
  settings: Settings | null;
  locked: boolean;
}) {
  const submitting = useNavigation().state === "submitting";
  const numberClass =
    "h-8 w-14 rounded-lg bg-canvas px-2 text-right text-sm outline-none ring-accent/40 focus:ring-2";

  return (
    <Card className="p-5">
      <h2 className="text-base font-semibold">Nomination rules</h2>
      <Form method="post" className="mt-4 flex flex-col">
        <input type="hidden" name="intent" value="rules" />
        <fieldset disabled={locked} className="flex flex-col">
          <label className="flex flex-col gap-1.5 text-[13px] text-muted">
            Who can nominate
            <select
              name="who"
              defaultValue={settings?.who ?? "listed_voters"}
              className="h-11 rounded-xl bg-canvas px-3 text-sm text-ink outline-none ring-accent/40 focus:ring-2"
            >
              {Object.entries(WHO_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="mt-3 flex items-center justify-between py-2 text-sm">
            Seconders needed
            <input
              type="number"
              name="seconders_required"
              min={0}
              max={10}
              defaultValue={settings?.seconders_required ?? 2}
              className={numberClass}
            />
          </label>
          <label className="flex items-center justify-between py-2 text-sm">
            Nominations per person per office
            <input
              type="number"
              name="per_person_per_office"
              min={1}
              max={10}
              defaultValue={settings?.per_person_per_office ?? 1}
              className={numberClass}
            />
          </label>
          <Toggle
            name="allow_self"
            label="Allow self-nomination"
            defaultChecked={settings?.allow_self ?? false}
          />
          <Toggle
            name="must_accept"
            label="Nominee must accept"
            defaultChecked
            disabled
          />
          <Toggle
            name="show_public"
            label="Show nominees publicly"
            defaultChecked={settings?.show_public ?? false}
          />
          <div className="mt-2 grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 text-xs text-muted">
              Opens
              <input
                type="datetime-local"
                name="opens_at"
                defaultValue={toLocal(settings?.opens_at ?? null)}
                className="h-10 rounded-lg bg-canvas px-2 text-[13px] text-ink"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-muted">
              Closes
              <input
                type="datetime-local"
                name="closes_at"
                defaultValue={toLocal(settings?.closes_at ?? null)}
                className="h-10 rounded-lg bg-canvas px-2 text-[13px] text-ink"
              />
            </label>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-muted">
            Approved nominees become candidates when nominations close.
          </p>
          {!locked && (
            <Button
              type="submit"
              variant="soft"
              disabled={submitting}
              className="mt-4"
            >
              {settings ? "Save rules" : "Open nominations with these rules"}
            </Button>
          )}
        </fieldset>
      </Form>
    </Card>
  );
}

/** Closing adds approved nominees to the ballot and can't be undone, so it asks twice. */
function CloseNominations() {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <Button
        onClick={() => setConfirming(true)}
        className="bg-graphite-950 shadow-none hover:bg-graphite-800"
      >
        Close nominations
      </Button>
    );
  }

  return (
    <Form method="post" className="flex gap-2">
      <input type="hidden" name="intent" value="close" />
      <Button variant="soft" onClick={() => setConfirming(false)}>
        Keep open
      </Button>
      <Button type="submit">Close and add approved nominees</Button>
    </Form>
  );
}

function CopyLink({ electionId }: { electionId: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <Button
      variant="secondary"
      onClick={async () => {
        await navigator.clipboard.writeText(
          `${window.location.origin}/vote/${electionId}/nominate`,
        );
        setCopied(true);
      }}
    >
      {copied ? "Link copied" : "Copy nomination link"}
    </Button>
  );
}

export default function Nominations({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { election, settings, summary, page, office } = loaderData;
  const closed = Boolean(settings?.closed_at);
  const open = election.nominations?.open ?? false;

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            {election.title}
            {settings && (
              <Badge tone={open ? "accent" : "neutral"} dot>
                {closed
                  ? `Closed ${shortDate(settings.closed_at)}`
                  : open
                    ? `Open · closes ${shortDate(settings.closes_at)}`
                    : "Not open"}
              </Badge>
            )}
          </>
        }
        title="Nominations"
        actions={
          settings &&
          !closed && (
            <>
              <CopyLink electionId={election.id} />
              <CloseNominations />
            </>
          )
        }
      />
      {actionData?.error && (
        <p className="mb-4 rounded-xl bg-warn-bg px-4 py-3 text-[13px] text-warn-fg">
          {actionData.error}
        </p>
      )}
      {actionData?.notice && (
        <p className="mb-4 rounded-xl bg-accent-tint px-4 py-3 text-[13px] text-accent-strong">
          {actionData.notice}
        </p>
      )}
      {summary && (
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label="Nominations" value={summary.total} />
          <Stat
            label="Waiting on seconders or nominee"
            value={summary.waiting}
          />
          <Stat
            label="Ready for your review"
            value={summary.ready}
            tone="accent"
          />
          <Stat label="Approved" value={summary.approved} />
        </div>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        {summary ? (
          <Board summary={summary} page={page} office={office} />
        ) : (
          <Card className="p-6 text-sm text-muted">
            Nominations are not set up for this election. Choose the rules to
            open them.
          </Card>
        )}
        <Rules settings={settings} locked={closed} />
      </div>
    </>
  );
}
