import { Card, CardHeader } from "../../../components/ui/card";
import {
  Field,
  FormMessage,
  Select,
  TextInput,
} from "../../../components/ui/form";
import {
  Form,
  Link,
  redirect,
  useNavigation,
  useRevalidator,
  useSearchParams,
} from "react-router";
import {
  IMPORT_STATUS_LABELS,
  TARGET_LABELS,
  isRunning,
  issueText,
} from "../../../lib/imports";
import { api, apiUrl, expectData } from "../../../lib/api";
import { errorMessage, text } from "../../../lib/forms";

import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import { PageHeader } from "../../../components/ui/page-header";
import type { Route } from "./+types/import";
import type { Schemas } from "@ballot/api-client";
import { StatTile } from "../../../components/ui/stat-tile";
import { useEffect } from "react";

type Job = Schemas["ImportJob"];
type Row = Schemas["ImportRow"];
type Filter = "needs_review" | "all" | Row["status"];

const PAGE_SIZE = 50;
const POLL_MS = 1500;
const STUCK_AFTER_MS = 10 * 60 * 1000;
const TARGETS = Object.keys(
  TARGET_LABELS,
) as Schemas["ColumnMapping"]["target"][];
const STEPS = ["Upload", "Map columns", "Check rows", "Review", "Imported"];
const FILTERS: { value: Filter; label: string }[] = [
  { value: "needs_review", label: "Needs a look" },
  { value: "invalid", label: "Invalid" },
  { value: "duplicate", label: "Duplicates" },
  { value: "update", label: "Updates" },
  { value: "new", label: "New" },
  { value: "all", label: "All rows" },
];

export const meta: Route.MetaFunction = () => [
  { title: "Import · Toneflix Ballot" },
];

export async function clientLoader({
  params,
  request,
}: Route.ClientLoaderArgs) {
  const search = new URL(request.url).searchParams;
  const path = { import: params.import };
  const view = await api
    .GET("/imports/{import}", {
      params: { path, query: { sheet: search.get("sheet") ?? undefined } },
    })
    .then(expectData);
  const filter = (search.get("filter") as Filter | null) ?? "needs_review";
  const rows =
    view.job.status === "review"
      ? await api
          .GET("/imports/{import}/rows", {
            params: {
              path,
              query: {
                filter,
                limit: PAGE_SIZE,
                cursor: search.get("cursor") ?? undefined,
              },
            },
          })
          .then(expectData)
      : null;

  return { ...view, rows, filter };
}

/** The mapping the form describes: one target per column, extra details named after their header. */
function mappingFrom(form: FormData): Schemas["ImportMapping"] {
  const columns: Schemas["ColumnMapping"][] = [];
  for (const [key, value] of form.entries()) {
    const match = /^target_(\d+)$/.exec(key);
    if (!match) {
      continue;
    }

    const index = Number(match[1]);
    const target = String(value) as Schemas["ColumnMapping"]["target"];
    columns.push(
      target === "attribute"
        ? {
            index,
            target,
            attribute: text(form, `header_${index}`) ?? `Column ${index + 1}`,
          }
        : { index, target },
    );
  }

  return { columns };
}

export async function clientAction({
  params,
  request,
}: Route.ClientActionArgs) {
  const form = await request.formData();
  const path = { import: params.import };

  switch (form.get("intent")) {
    case "map": {
      const { error } = await api.POST("/imports/{import}/mapping", {
        params: { path },
        body: {
          mapping: mappingFrom(form),
          sheet: text(form, "sheet") ?? undefined,
        },
      });

      return error ? { error: errorMessage(error) } : null;
    }
    case "resolve":
    case "edit": {
      const fields =
        form.get("intent") === "edit"
          ? {
              full_name: text(form, "full_name"),
              email: text(form, "email"),
              phone: text(form, "phone"),
              external_ref: text(form, "external_ref"),
            }
          : undefined;
      const resolution =
        form.get("intent") === "resolve"
          ? (String(form.get("resolution")) as Row["resolution"])
          : undefined;
      const { error } = await api.PATCH("/imports/{import}/rows/{row}", {
        params: { path: { ...path, row: Number(form.get("row")) } },
        body: { fields, resolution },
      });

      return error ? { error: errorMessage(error) } : null;
    }
    case "commit": {
      const { error } = await api.POST("/imports/{import}/commit", {
        params: { path },
      });

      return error ? { error: errorMessage(error) } : null;
    }
    case "cancel": {
      const { error } = await api.DELETE("/imports/{import}", {
        params: { path },
      });

      return error
        ? { error: errorMessage(error) }
        : redirect(`/w/${params.workspace}/registry`);
    }
  }

  return null;
}

function stepOf(job: Job): number {
  switch (job.status) {
    case "mapping":
      return 1;
    case "staging":
      return 2;
    case "review":
    case "committing":
      return 3;
    default:
      return 4;
  }
}

function Stepper({ job }: { job: Job }) {
  const current = stepOf(job);

  return (
    <ol className="mb-6 flex flex-wrap gap-x-5 gap-y-2 text-[12px]">
      {STEPS.map((step, index) => (
        <li
          key={step}
          className={`flex items-center gap-2 ${index <= current ? "text-ink" : "text-muted"}`}
        >
          <span
            className={`grid size-5 place-items-center rounded-full text-[11px] font-semibold ${
              index < current
                ? "bg-ink text-white"
                : index === current
                  ? "bg-accent text-white"
                  : "bg-white shadow-card"
            }`}
          >
            {index + 1}
          </span>
          {step}
        </li>
      ))}
    </ol>
  );
}

function Mapping({
  job,
  preview,
}: {
  job: Job;
  preview: Schemas["ImportPreview"];
}) {
  const busy = useNavigation().state === "submitting";
  const suggested = new Map(
    preview.suggested.columns.map((column) => [column.index, column.target]),
  );
  const columns = preview.headers.map((header, index) => ({
    id: `column-${index}`,
    header,
    index,
  }));

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Match your columns"
        action={
          <span className="text-[12px] text-muted">
            {job.total_rows.toLocaleString("en")} rows found
          </span>
        }
      />
      {preview.sheets.length > 1 && (
        <Form method="get" className="flex items-end gap-2 px-5 pb-4">
          <Field label="Sheet">
            <Select
              name="sheet"
              defaultValue={preview.sheet ?? ""}
              className="min-w-48"
            >
              {preview.sheets.map((sheet) => (
                <option key={sheet}>{sheet}</option>
              ))}
            </Select>
          </Field>
          <Button type="submit" variant="secondary">
            Preview
          </Button>
        </Form>
      )}
      <Form method="post">
        <input type="hidden" name="intent" value="map" />
        {preview.sheet && (
          <input type="hidden" name="sheet" value={preview.sheet} />
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="align-top">
                {columns.map(({ id, header, index }) => (
                  <th
                    key={id}
                    className="min-w-44 px-3 py-2 first:pl-5 last:pr-5"
                  >
                    <p className="mb-1.5 truncate text-[11px] font-medium text-muted">
                      {header || `Column ${index + 1}`}
                    </p>
                    <input
                      type="hidden"
                      name={`header_${index}`}
                      value={header}
                    />
                    <Select
                      name={`target_${index}`}
                      defaultValue={suggested.get(index) ?? "ignore"}
                      className="h-9 text-[13px]"
                    >
                      {TARGETS.map((target) => (
                        <option key={target} value={target}>
                          {TARGET_LABELS[target]}
                        </option>
                      ))}
                    </Select>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {preview.rows.map((row) => (
                <tr key={row.number} className="border-t border-canvas">
                  {columns.map(({ id, index }) => (
                    <td
                      key={id}
                      className="max-w-56 truncate px-3 py-2.5 first:pl-5 last:pr-5"
                    >
                      {row.cells[index] || (
                        <span className="text-muted">–</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-canvas px-5 py-4">
          <p className="text-[12px] text-muted">
            Showing the first {preview.rows.length} rows. Map at least a name
            and one contact column.
          </p>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Check rows"}
          </Button>
        </div>
      </Form>
    </Card>
  );
}

function Progress({ job }: { job: Job }) {
  const revalidator = useRevalidator();
  const done =
    job.status === "committing" ? job.committed_rows : job.staged_rows;
  const percent = job.total_rows
    ? Math.round((done / job.total_rows) * 100)
    : 0;
  const stuck =
    job.status === "staging" &&
    Date.now() - new Date(job.updated_at).getTime() > STUCK_AFTER_MS;

  useEffect(() => {
    const timer = setInterval(() => {
      if (revalidator.state === "idle") {
        revalidator.revalidate();
      }
    }, POLL_MS);

    return () => clearInterval(timer);
  }, [revalidator]);

  return (
    <Card className="p-6">
      <p className="text-sm font-semibold">
        {job.status === "committing" ? "Saving members" : "Checking rows"}
      </p>
      <p className="mt-1 text-[13px] text-muted">
        {done.toLocaleString("en")} of {job.total_rows.toLocaleString("en")}{" "}
        rows. You can leave this page; it keeps going.
      </p>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-canvas">
        <div
          className="h-full rounded-full bg-accent transition-[width]"
          style={{ width: `${percent}%` }}
        />
      </div>
      {stuck && (
        <Form method="post" className="mt-4 flex flex-wrap items-center gap-3">
          <input type="hidden" name="intent" value="cancel" />
          <p className="text-[12px] text-warn-fg">
            No progress for a while. Nothing has been saved yet.
          </p>
          <Button type="submit" variant="secondary">
            Cancel import
          </Button>
        </Form>
      )}
    </Card>
  );
}

function RowStatus({ row }: { row: Row }) {
  if (row.resolution) {
    const labels = {
      merge: "Will merge",
      keep_both: "Keeping both",
      skip: "Skipped",
    };

    return <Badge>{labels[row.resolution]}</Badge>;
  }

  switch (row.status) {
    case "invalid":
      return <Badge tone="danger">Invalid</Badge>;
    case "duplicate":
      return <Badge tone="warn">Duplicate</Badge>;
    case "update":
      return <Badge tone="accent">Updates a member</Badge>;
    default:
      return <Badge tone="accent">New</Badge>;
  }
}

function ReviewRow({ row }: { row: Row }) {
  const busy = useNavigation().state === "submitting";
  const errors = row.issues.filter((issue) => issue.severity !== "notice");

  return (
    <li className="border-t border-canvas px-5 py-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-medium">
            <span className="mr-2 text-[11px] text-muted">
              Row {row.row_number}
            </span>
            {row.full_name ?? row.input.full_name ?? (
              <span className="text-muted">No name</span>
            )}
          </p>
          <p className="mt-0.5 text-[12px] text-muted">
            {[
              row.email ?? row.input.email,
              row.phone ?? row.input.phone,
              row.external_ref,
            ]
              .filter(Boolean)
              .join(" · ") || "No contact details"}
          </p>
          {errors.length > 0 && (
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
              {errors.map((issue) => (
                <li key={`${issue.code}-${issue.field}`}>
                  <Badge tone={issue.severity === "error" ? "danger" : "warn"}>
                    {issueText(issue)}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
          {row.status === "duplicate" && (
            <p className="mt-1.5 text-[12px] text-muted">
              {row.match_row_number
                ? `Same person as row ${row.match_row_number} in this file.`
                : "Already in the registry."}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RowStatus row={row} />
          {row.status === "duplicate" &&
            (["merge", "keep_both", "skip"] as const).map((resolution) => (
              <Form method="post" key={resolution}>
                <input type="hidden" name="intent" value="resolve" />
                <input type="hidden" name="row" value={row.row_number} />
                <input type="hidden" name="resolution" value={resolution} />
                <button
                  type="submit"
                  disabled={busy || row.resolution === resolution}
                  className="h-8 rounded-lg bg-canvas px-2.5 text-[12px] font-medium hover:bg-accent-tint disabled:opacity-50"
                >
                  {
                    { merge: "Merge", keep_both: "Keep both", skip: "Skip" }[
                      resolution
                    ]
                  }
                </button>
              </Form>
            ))}
        </div>
      </div>
      {row.status === "invalid" && (
        <details className="mt-2">
          <summary className="cursor-pointer text-[12px] font-medium text-accent-strong">
            Fix this row
          </summary>
          <Form method="post" className="mt-3 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="intent" value="edit" />
            <input type="hidden" name="row" value={row.row_number} />
            <Field label="Full name">
              <TextInput
                name="full_name"
                defaultValue={row.input.full_name ?? ""}
              />
            </Field>
            <Field label="Member number">
              <TextInput
                name="external_ref"
                defaultValue={row.input.external_ref ?? ""}
              />
            </Field>
            <Field label="Email">
              <TextInput name="email" defaultValue={row.input.email ?? ""} />
            </Field>
            <Field label="Phone">
              <TextInput name="phone" defaultValue={row.input.phone ?? ""} />
            </Field>
            <div className="sm:col-span-2">
              <Button type="submit" variant="secondary" disabled={busy}>
                Save and recheck
              </Button>
            </div>
          </Form>
        </details>
      )}
    </li>
  );
}

function Review({
  job,
  rows,
  filter,
}: {
  job: Job;
  rows: Schemas["ImportRowPage"];
  filter: Filter;
}) {
  const [params] = useSearchParams();
  const navigation = useNavigation();
  const intent =
    navigation.state === "submitting"
      ? navigation.formData?.get("intent")
      : null;
  const importable = job.counts.new + job.counts.update + job.counts.duplicate;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="New members"
          value={job.counts.new.toLocaleString("en")}
        />
        <StatTile
          label="Updates"
          value={job.counts.update.toLocaleString("en")}
        >
          <span className="text-muted">
            Matched by member number or contact
          </span>
        </StatTile>
        <StatTile
          label="Duplicates"
          value={job.counts.duplicate.toLocaleString("en")}
          tone="warn"
        >
          Merged unless you choose otherwise
        </StatTile>
        <StatTile
          label="Invalid"
          value={job.counts.invalid.toLocaleString("en")}
          tone="danger"
        >
          Skipped unless fixed
        </StatTile>
      </div>

      <Card className="mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-3">
          <nav className="flex flex-wrap gap-1">
            {FILTERS.map((option) => (
              <Link
                key={option.value}
                to={`?filter=${option.value}`}
                className={`rounded-lg px-2.5 py-1.5 text-[12px] font-medium ${
                  filter === option.value
                    ? "bg-ink text-white"
                    : "text-muted hover:bg-canvas"
                }`}
              >
                {option.label}
              </Link>
            ))}
          </nav>
          <a
            href={apiUrl(`/imports/${job.id}/problems.csv`)}
            className="text-[12px] font-medium text-accent-strong"
          >
            Download problem rows (CSV)
          </a>
        </div>
        <ul>
          {rows.items.map((row) => (
            <ReviewRow key={row.row_number} row={row} />
          ))}
          {rows.items.length === 0 && (
            <li className="border-t border-canvas px-5 py-6 text-[13px] text-muted">
              {filter === "needs_review"
                ? "Nothing needs a look. Every row is ready."
                : "No rows here."}
            </li>
          )}
        </ul>
        {rows.next_cursor && (
          <div className="border-t border-canvas px-5 py-3 text-right text-[13px]">
            <Link
              to={`?${new URLSearchParams({ ...Object.fromEntries(params), cursor: rows.next_cursor })}`}
              className="font-medium text-accent-strong"
            >
              Next page
            </Link>
          </div>
        )}
      </Card>

      <div className="mt-6 lg:sticky lg:bottom-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink px-5 py-4 text-white shadow-card">
        <p className="text-[13px]">
          {importable.toLocaleString("en")} rows will be saved
          {job.election_id ? " and added to the voter list" : ""}. Duplicates
          merge unless you choose otherwise; invalid and skipped rows are left
          out.
        </p>
        <div className="flex gap-2">
          <Form method="post">
            <input type="hidden" name="intent" value="cancel" />
            <Button
              type="submit"
              variant="secondary"
              disabled={intent !== null}
            >
              Cancel import
            </Button>
          </Form>
          <Form method="post">
            <input type="hidden" name="intent" value="commit" />
            <Button type="submit" disabled={intent !== null}>
              {intent === "commit" ? "Starting…" : "Import members"}
            </Button>
          </Form>
        </div>
      </div>
    </>
  );
}

function Finished({ job, workspace }: { job: Job; workspace: string }) {
  if (job.status === "committed") {
    return (
      <Card className="p-6">
        <p className="text-sm font-semibold">Import finished</p>
        <p className="mt-1 text-[13px] text-muted">
          {job.counts.new.toLocaleString("en")} new,{" "}
          {job.counts.update.toLocaleString("en")} updated and{" "}
          {job.counts.duplicate.toLocaleString("en")} duplicates handled as you
          chose
          {job.election_id ? ", all on the voter list" : ""}.{" "}
          {job.counts.invalid.toLocaleString("en")} invalid rows were left out.
        </p>
        <div className="mt-4 flex gap-4 text-[13px] font-medium text-accent-strong">
          <Link to={`/w/${workspace}/registry`}>Open the registry</Link>
          {job.election_id && (
            <Link to={`/w/${workspace}/elections/${job.election_id}/voters`}>
              Open the voter list
            </Link>
          )}
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-6">
      <p className="text-sm font-semibold">
        {job.status === "failed"
          ? "This import failed"
          : "This import was cancelled"}
      </p>
      <p className="mt-1 text-[13px] text-muted">
        {job.error ?? "Nothing was saved. Upload the file again to retry."}
      </p>
      <Link
        to={`/w/${workspace}/registry`}
        className="mt-4 inline-block text-[13px] font-medium text-accent-strong"
      >
        Back to the registry
      </Link>
    </Card>
  );
}

export default function ImportJob({
  loaderData,
  actionData,
  params,
}: Route.ComponentProps) {
  const { job, preview, rows, filter } = loaderData;

  return (
    <>
      <PageHeader
        eyebrow={
          <Link
            to={`/w/${params.workspace}/registry`}
            className="hover:text-ink"
          >
            Voter registry
          </Link>
        }
        title={job.file_name}
        actions={
          <Badge tone={job.status === "failed" ? "danger" : "accent"}>
            {IMPORT_STATUS_LABELS[job.status]}
          </Badge>
        }
      />
      <Stepper job={job} />
      {actionData?.error && (
        <div className="mb-4">
          <FormMessage>{actionData.error}</FormMessage>
        </div>
      )}
      {job.status === "mapping" && preview && (
        <Mapping job={job} preview={preview} />
      )}
      {isRunning(job.status) && <Progress job={job} />}
      {job.status === "review" && rows && (
        <Review job={job} rows={rows} filter={filter} />
      )}
      {(job.status === "committed" ||
        job.status === "failed" ||
        job.status === "cancelled") && (
        <Finished job={job} workspace={params.workspace} />
      )}
    </>
  );
}
