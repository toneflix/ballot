import { Card, CardHeader } from "../../components/ui/card";
import {
  Field,
  FormMessage,
  Select,
  TextInput,
} from "../../components/ui/form";
import { Form, Link, useNavigation } from "react-router";
import { api, expectData } from "../../lib/api";
import { errorMessage, text } from "../../lib/forms";

import { Button } from "../../components/ui/button";
import { PageHeader } from "../../components/ui/page-header";
import type { Route } from "./+types/settings";
import { countryName } from "../../lib/format";
import { workspaceViews } from "../../lib/workspace";

export const meta: Route.MetaFunction = () => [
  { title: "Settings · Toneflix Ballot" },
];

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const [view, regions] = await Promise.all([
    workspaceViews.load(params.workspace),
    api.GET("/reference/phone-regions").then(expectData),
  ]);

  return { view, regions: regions.regions };
}

export async function clientAction({
  params,
  request,
}: Route.ClientActionArgs) {
  const form = await request.formData();
  const { error } = await api.PATCH("/workspaces/{workspace}", {
    params: { path: { workspace: params.workspace } },
    body: {
      name: text(form, "name") ?? "",
      country: text(form, "country") ?? "",
      phone_region: text(form, "phone_region") ?? "",
    },
  });
  workspaceViews.clear();

  return error ? { error: errorMessage(error) } : { ok: "Settings saved." };
}

export default function Settings({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { view, regions } = loaderData;
  const { workspace, permissions } = view;
  const canEdit = permissions.includes("manage_workspace");
  const busy = useNavigation().state === "submitting";

  return (
    <>
      <PageHeader eyebrow={workspace.name} title="Settings" />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card className="p-6">
          <Form method="post" className="flex flex-col gap-4">
            <Field label="Workspace name">
              <TextInput
                name="name"
                required
                maxLength={120}
                defaultValue={workspace.name}
                disabled={!canEdit}
              />
            </Field>
            <Field label="Address" hint="Used in links. It cannot be changed.">
              <TextInput value={`/w/${workspace.slug}`} disabled readOnly />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Country" hint="Two-letter code, such as NG.">
                <TextInput
                  name="country"
                  required
                  maxLength={2}
                  defaultValue={workspace.country}
                  disabled={!canEdit}
                />
              </Field>
              <Field
                label="Default phone region"
                hint="How numbers like 0803… are read on import."
              >
                <Select
                  name="phone_region"
                  defaultValue={workspace.phone_region}
                  disabled={!canEdit}
                >
                  {regions.map((region) => (
                    <option key={region} value={region}>
                      {countryName(region)} ({region})
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {canEdit && (
              <Button type="submit" disabled={busy} className="self-start">
                Save changes
              </Button>
            )}
            {actionData && "error" in actionData && (
              <FormMessage>{actionData.error}</FormMessage>
            )}
            {actionData && "ok" in actionData && (
              <FormMessage tone="ok">{actionData.ok}</FormMessage>
            )}
          </Form>
        </Card>
        <Card>
          <CardHeader title="Branding" />
          <p className="px-5 text-[13px] text-muted">
            The logo and colour scheme voters see on their pages, the results
            page and messages.
          </p>
          <div className="px-5 pt-3 pb-5">
            <Link
              to="branding"
              className="text-[13px] font-medium text-accent-strong hover:underline"
            >
              Edit branding
            </Link>
          </div>
        </Card>
      </div>
    </>
  );
}
