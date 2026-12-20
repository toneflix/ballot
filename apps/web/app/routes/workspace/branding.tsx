import {
  BrandedLayout,
  WorkspaceLogo,
} from "../../components/shell/branded-layout";
import { Form, useNavigation } from "react-router";
import { api, expectData } from "../../lib/api";

import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { Notice } from "../../components/ui/auth-card";
import { PageHeader } from "../../components/ui/page-header";
import type { Route } from "./+types/branding";
import type { Schemas } from "@ballot/api-client";
import { useState } from "react";
import { workspaceViews } from "../../lib/workspace";

export const meta: Route.MetaFunction = () => [
  { title: "Branding · Toneflix Ballot" },
];

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const view = await workspaceViews.load(params.workspace);
  const [branding, schemes] = await Promise.all([
    api
      .GET("/workspaces/{workspace}/branding", {
        params: { path: { workspace: view.workspace.id } },
      })
      .then(expectData),
    api.GET("/branding/color-schemes").then(expectData),
  ]);

  return {
    workspace: view.workspace,
    canEdit: view.permissions.includes("manage_workspace"),
    branding,
    schemes: schemes.items,
  };
}

export async function clientAction({
  params,
  request,
}: Route.ClientActionArgs) {
  const { workspace } = await workspaceViews.load(params.workspace);
  const form = await request.formData();
  const path = { workspace: workspace.id };
  const intent = form.get("intent");

  const result =
    intent === "upload"
      ? await uploadLogo(workspace.id, form.get("logo"))
      : intent === "remove"
        ? await api.DELETE("/workspaces/{workspace}/branding/logo", {
            params: { path },
          })
        : await api.PUT("/workspaces/{workspace}/branding/color-scheme", {
            params: { path },
            body: { color_scheme: String(form.get("color_scheme") ?? "") },
          });

  return { error: result.error?.error.message ?? null };
}

function uploadLogo(workspaceId: string, file: FormDataEntryValue | null) {
  const logo = file instanceof File ? file : new File([], "empty");

  return api.PUT("/workspaces/{workspace}/branding/logo", {
    params: { path: { workspace: workspaceId } },
    body: logo as unknown as string,
    bodySerializer: (body) => body as unknown as BodyInit,
    headers: { "Content-Type": logo.type || "application/octet-stream" },
  });
}

function Swatches({ palette }: { palette: Schemas["Palette"] }) {
  return (
    <span className="flex -space-x-1.5">
      <span
        className="size-5 rounded-full ring-2 ring-white"
        style={{ background: palette.dark }}
      />
      <span
        className="size-5 rounded-full ring-2 ring-white"
        style={{ background: palette.accent }}
      />
    </span>
  );
}

function VoterPreview({ branding }: { branding: Schemas["Branding"] }) {
  return (
    <div className="overflow-hidden rounded-[28px] bg-canvas shadow-card ring-8 ring-white">
      <div className="pointer-events-none origin-top scale-[0.9]">
        <BrandedLayout
          branding={branding}
          header={<p className="text-xl font-semibold">2026 exco election</p>}
        >
          <div className="space-y-2 rounded-2xl bg-white p-3 shadow-card">
            <div className="flex items-center gap-3 rounded-xl bg-accent-tint p-3 ring-2 ring-accent">
              <span className="grid size-8 place-items-center rounded-full bg-accent-strong text-[11px] font-semibold text-white">
                CA
              </span>
              <span className="text-sm font-semibold">Candidate A</span>
            </div>
            <div className="flex items-center gap-3 rounded-xl p-3">
              <span className="grid size-8 place-items-center rounded-full bg-canvas text-[11px] font-semibold text-muted">
                CB
              </span>
              <span className="text-sm">Candidate B</span>
            </div>
            <span className="flex h-11 items-center justify-center rounded-xl bg-accent-strong text-sm font-semibold text-white">
              Review and submit
            </span>
          </div>
        </BrandedLayout>
      </div>
    </div>
  );
}

export default function BrandingSettings({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { branding, schemes, canEdit } = loaderData;
  const busy = useNavigation().state !== "idle";
  const custom = branding.color_scheme.startsWith("#");
  const [accent, setAccent] = useState(
    custom ? branding.color_scheme : branding.palette.accent,
  );

  return (
    <>
      <PageHeader eyebrow="Settings / Branding" title="Branding" />
      <p className="-mt-3 mb-6 max-w-2xl text-sm text-muted">
        Applies to this workspace's voter pages, results page and messages. The
        Toneflix Ballot logo stays in the app and in the footer.
      </p>
      {!canEdit && (
        <Notice tone="warn">Only workspace owners can change branding.</Notice>
      )}
      {actionData?.error && <Notice tone="warn">{actionData.error}</Notice>}

      <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="text-sm font-semibold">Logo</h2>
            <div className="mt-4 flex flex-wrap items-center gap-5">
              <WorkspaceLogo branding={branding} size="lg" />
              <div>
                <Form method="post" encType="multipart/form-data">
                  <input type="hidden" name="intent" value="upload" />
                  <label
                    className={`inline-flex h-10 cursor-pointer items-center rounded-xl bg-graphite-950 px-4 text-sm font-semibold text-white ${canEdit ? "" : "pointer-events-none opacity-60"}`}
                  >
                    Upload logo
                    <input
                      type="file"
                      name="logo"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="sr-only"
                      disabled={!canEdit || busy}
                      onChange={(event) =>
                        event.currentTarget.form?.requestSubmit()
                      }
                    />
                  </label>
                </Form>
                {branding.logo_path && (
                  <Form method="post" className="mt-2">
                    <Button
                      variant="secondary"
                      name="intent"
                      value="remove"
                      disabled={!canEdit || busy}
                    >
                      Remove
                    </Button>
                  </Form>
                )}
                <p className="mt-2 text-[12px] text-muted">
                  PNG, JPEG, WebP or SVG, square, at least 256 × 256 px, up to 1
                  MB
                </p>
              </div>
            </div>
            <div className="mt-5 rounded-xl bg-canvas p-4 text-[13px] leading-6">
              <p className="font-semibold">Where it appears</p>
              <p className="text-muted">
                Voter sign-in, code and ballot screens, next to the workspace
                name
              </p>
              <p className="text-muted">The public results page header</p>
              <p className="text-muted">Code and notice emails</p>
              <p className="text-graphite-400">
                Not in the admin app, which keeps the Toneflix Ballot logo
              </p>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-semibold">Colour scheme</h2>
            <Form method="post" className="mt-4 grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="intent" value="scheme" />
              {schemes.map((scheme) => {
                const selected = scheme.value === branding.color_scheme;

                return (
                  <button
                    key={scheme.value}
                    type="submit"
                    name="color_scheme"
                    value={scheme.value}
                    disabled={!canEdit || busy}
                    aria-pressed={selected}
                    className={`flex h-14 items-center gap-3 rounded-xl px-4 text-left text-sm font-medium transition-colors ${
                      selected
                        ? "bg-white ring-2 ring-graphite-950"
                        : "bg-canvas hover:bg-[#efefed]"
                    }`}
                  >
                    <Swatches palette={scheme.palette} />
                    {scheme.label}
                  </button>
                );
              })}
            </Form>
            <Form
              method="post"
              className="mt-5 flex flex-wrap items-center justify-between gap-3"
            >
              <input type="hidden" name="intent" value="scheme" />
              <label htmlFor="accent" className="text-sm">
                Custom accent colour
              </label>
              <span className="flex items-center gap-2">
                <span className="font-mono text-[12px] text-muted">
                  {accent.toUpperCase()}
                </span>
                <input
                  id="accent"
                  type="color"
                  name="color_scheme"
                  value={accent}
                  disabled={!canEdit || busy}
                  onChange={(event) => setAccent(event.target.value)}
                  className="h-8 w-10 cursor-pointer rounded-md bg-transparent"
                />
                <Button
                  variant="secondary"
                  disabled={
                    !canEdit || busy || accent === branding.color_scheme
                  }
                >
                  Use colour
                </Button>
              </span>
            </Form>
            <p className="mt-4 text-[12px] text-muted">
              Colours that would make text hard to read are adjusted
              automatically. Yellow and red stay reserved for warnings.
            </p>
          </Card>
        </div>

        <aside>
          <p className="mb-2 text-[13px] font-medium text-muted">
            Voter preview
          </p>
          <VoterPreview branding={branding} />
        </aside>
      </div>
    </>
  );
}
