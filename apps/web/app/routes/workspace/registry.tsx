import { Card, CardHeader } from "../../components/ui/card";
import {
  Field,
  FormMessage,
  Select,
  TextInput,
} from "../../components/ui/form";
import {
  Form,
  Link,
  redirect,
  useNavigation,
  useSearchParams,
} from "react-router";
import { api, expectData } from "../../lib/api";
import { errorMessage, text } from "../../lib/forms";

import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { IMPORT_STATUS_LABELS } from "../../lib/imports";
import { PageHeader } from "../../components/ui/page-header";
import type { Route } from "./+types/registry";
import { StatTile } from "../../components/ui/stat-tile";
import { shortDate } from "../../lib/format";
import { workspaceViews } from "../../lib/workspace";

const PAGE_SIZE = 50;
const RECENT_IMPORTS = 5;
const ELECTION_CHOICES = 50;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

export const meta: Route.MetaFunction = () => [
  { title: "Voter registry · Toneflix Ballot" },
];

export async function clientLoader({
  params,
  request,
}: Route.ClientLoaderArgs) {
  const view = await workspaceViews.load(params.workspace);
  const path = { workspace: view.workspace.id };
  const search = new URL(request.url).searchParams;
  const canImport = view.permissions.includes("run_imports");
  const [summary, members, imports, elections] = await Promise.all([
    api
      .GET("/workspaces/{workspace}/registry-summary", { params: { path } })
      .then(expectData),
    api
      .GET("/workspaces/{workspace}/members", {
        params: {
          path,
          query: {
            limit: PAGE_SIZE,
            cursor: search.get("cursor") ?? undefined,
            q: search.get("q") ?? undefined,
          },
        },
      })
      .then(expectData),
    view.permissions.includes("read_import_status")
      ? api
          .GET("/workspaces/{workspace}/imports", {
            params: { path, query: { limit: RECENT_IMPORTS } },
          })
          .then(expectData)
      : null,
    canImport
      ? api
          .GET("/workspaces/{workspace}/elections", {
            params: { path, query: { limit: ELECTION_CHOICES } },
          })
          .then(expectData)
      : null,
  ]);

  return {
    view,
    summary,
    members,
    imports: imports?.items ?? [],
    elections: elections?.items ?? [],
  };
}

export async function clientAction({
  params,
  request,
}: Route.ClientActionArgs) {
  const view = await workspaceViews.load(params.workspace);
  const path = { workspace: view.workspace.id };
  const form = await request.formData();

  if (form.get("intent") === "import") {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return { error: "Choose a file to import." };
    }
    if (file.size > MAX_FILE_BYTES) {
      return {
        error: "The file is larger than 5 MB. Split it and import each part.",
      };
    }

    const { data, error } = await api.POST("/workspaces/{workspace}/imports", {
      params: {
        path,
        query: {
          file_name: file.name,
          election: text(form, "election_id") ?? undefined,
        },
      },
      body: file as unknown as string,
      bodySerializer: (body) => body,
      headers: { "Content-Type": "application/octet-stream" },
    });
    if (!data) {
      return { error: errorMessage(error) };
    }

    return redirect(`/w/${params.workspace}/registry/imports/${data.job.id}`);
  }

  const { data, error } = await api.POST("/workspaces/{workspace}/members", {
    params: { path },
    body: {
      full_name: text(form, "full_name"),
      email: text(form, "email"),
      phone: text(form, "phone"),
      external_ref: text(form, "external_ref"),
    },
  });

  return data
    ? { ok: `${data.member.full_name} added to the registry.` }
    : { error: errorMessage(error) };
}

function contact(member: { email: string | null; phone: string | null }) {
  if (member.email) {
    return member.email;
  }

  return member.phone ? (
    <Badge>Phone only</Badge>
  ) : (
    <Badge tone="warn">No contact</Badge>
  );
}

export default function Registry({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { view, summary, members, imports, elections } = loaderData;
  const [params] = useSearchParams();
  const navigation = useNavigation();
  const submitting =
    navigation.state === "submitting"
      ? navigation.formData?.get("intent")
      : null;
  const canImport = view.permissions.includes("run_imports");
  const canManage = view.permissions.includes("manage_registry");
  const percent = (value: number) =>
    summary.total
      ? `${Math.round((value / summary.total) * 100)}% of members`
      : "";

  return (
    <>
      <PageHeader eyebrow={view.workspace.name} title="Voter registry" />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Members" value={summary.total.toLocaleString("en")} />
        <StatTile
          label="Reachable by email"
          value={summary.reachable_by_email.toLocaleString("en")}
        >
          <span className="text-muted">
            {percent(summary.reachable_by_email)}
          </span>
        </StatTile>
        <StatTile
          label="Phone only"
          value={summary.phone_only.toLocaleString("en")}
        >
          <span className="text-muted">Codes go by SMS</span>
        </StatTile>
        <StatTile
          label="No contact"
          value={summary.no_contact.toLocaleString("en")}
          tone="warn"
        >
          Umpires review these
        </StatTile>
      </div>

      {actionData && (
        <div className="mt-4">
          {"error" in actionData ? (
            <FormMessage>{actionData.error}</FormMessage>
          ) : (
            <FormMessage tone="ok">{actionData.ok}</FormMessage>
          )}
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card className="min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-3">
            <h2 className="text-sm font-semibold">Members</h2>
            <Form method="get" className="flex w-full max-w-xs gap-2">
              <TextInput
                name="q"
                defaultValue={params.get("q") ?? ""}
                placeholder="Search members"
                className="h-9"
              />
              <Button
                type="submit"
                variant="secondary"
                className="h-9 px-3 text-[13px]"
              >
                Search
              </Button>
            </Form>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-[13px]">
              <thead className="text-[11px] text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Name</th>
                  <th className="px-5 py-2.5 font-medium">Member number</th>
                  <th className="px-5 py-2.5 font-medium">Email</th>
                  <th className="px-5 py-2.5 font-medium">Phone</th>
                </tr>
              </thead>
              <tbody>
                {members.items.map((member) => (
                  <tr key={member.id} className="border-t border-canvas">
                    <td className="whitespace-nowrap px-5 py-3 font-medium">
                      {member.full_name}
                      {member.sample && (
                        <span className="ml-2">
                          <Badge>Sample</Badge>
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-muted">
                      {member.external_ref ?? "–"}
                    </td>
                    <td className="px-5 py-3">{contact(member)}</td>
                    <td className="px-5 py-3 font-mono text-[12px]">
                      {member.phone ?? "–"}
                    </td>
                  </tr>
                ))}
                {members.items.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-5 py-6 text-muted">
                      {params.get("q")
                        ? "No members match."
                        : "The registry is empty. Import a member list to begin."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {members.next_cursor && (
            <div className="border-t border-canvas px-5 py-3 text-right text-[13px]">
              <Link
                to={`?${new URLSearchParams({ ...Object.fromEntries(params), cursor: members.next_cursor })}`}
                className="font-medium text-accent-strong"
              >
                Next page
              </Link>
            </div>
          )}
        </Card>

        <div className="flex flex-col gap-6">
          {canImport && (
            <Card>
              <CardHeader title="Import a member list" />
              <Form
                method="post"
                encType="multipart/form-data"
                className="flex flex-col gap-4 px-5 pb-5"
              >
                <input type="hidden" name="intent" value="import" />
                <Field
                  label="File"
                  hint="CSV, Excel (.xlsx) or contacts (.vcf), up to 5 MB."
                >
                  <input
                    name="file"
                    type="file"
                    required
                    accept=".csv,.xlsx,.vcf,text/csv,text/vcard"
                    className="rounded-xl bg-canvas p-2 text-[13px] font-normal file:mr-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-1.5 file:text-[13px] file:font-semibold file:shadow-card"
                  />
                </Field>
                <Field
                  label="Also add to an election"
                  hint="Optional. Members are added to its voter list."
                >
                  <Select
                    name="election_id"
                    defaultValue={params.get("election") ?? ""}
                  >
                    <option value="">Registry only</option>
                    {elections.map((election) => (
                      <option key={election.id} value={election.id}>
                        {election.title}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Button type="submit" disabled={submitting === "import"}>
                  {submitting === "import"
                    ? "Uploading…"
                    : "Upload and map columns"}
                </Button>
              </Form>
            </Card>
          )}

          {canManage && (
            <Card>
              <CardHeader title="Add a member" />
              <Form method="post" className="flex flex-col gap-4 px-5 pb-5">
                <input type="hidden" name="intent" value="add" />
                <Field label="Full name">
                  <TextInput name="full_name" required maxLength={200} />
                </Field>
                <Field label="Email">
                  <TextInput name="email" type="email" />
                </Field>
                <Field
                  label="Phone"
                  hint="Local numbers use the workspace country."
                >
                  <TextInput name="phone" type="tel" />
                </Field>
                <Field label="Member number">
                  <TextInput name="external_ref" maxLength={100} />
                </Field>
                <Button
                  type="submit"
                  variant="secondary"
                  disabled={submitting === "add"}
                >
                  Add member
                </Button>
              </Form>
            </Card>
          )}

          {imports.length > 0 && (
            <Card>
              <CardHeader title="Recent imports" />
              <ul className="px-2 pb-3">
                {imports.map((job) => (
                  <li key={job.id}>
                    <Link
                      to={`imports/${job.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-canvas"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-medium">
                          {job.file_name}
                        </span>
                        <span className="text-[11px] text-muted">
                          {job.total_rows.toLocaleString("en")} rows ·{" "}
                          {shortDate(job.created_at)}
                        </span>
                      </span>
                      <Badge
                        tone={
                          job.status === "failed"
                            ? "danger"
                            : job.status === "committed"
                              ? "neutral"
                              : "accent"
                        }
                      >
                        {IMPORT_STATUS_LABELS[job.status]}
                      </Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
