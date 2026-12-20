import { Field, FormMessage, Select, TextInput } from "../components/ui/form";
import { Form, Link, redirect, useNavigation } from "react-router";
import { api, expectData } from "../lib/api";
import { errorMessage, text } from "../lib/forms";

import { AuthCard } from "../components/ui/auth-card";
import { Button } from "../components/ui/button";
import type { Route } from "./+types/workspaces-new";
import { countryName } from "../lib/format";

export const meta: Route.MetaFunction = () => [
  { title: "New workspace · Toneflix Ballot" },
];

export async function clientLoader() {
  const [me, regions] = await Promise.all([
    api.GET("/me").then((result) => expectData(result, "/sign-in")),
    api.GET("/reference/phone-regions").then(expectData),
  ]);
  if (!me.permissions.includes("create_workspace")) {
    throw redirect("/");
  }

  return { regions: regions.regions };
}

export async function clientAction({ request }: Route.ClientActionArgs) {
  const form = await request.formData();
  const { data, error } = await api.POST("/workspaces", {
    body: {
      slug: text(form, "slug") ?? "",
      name: text(form, "name") ?? "",
      country: text(form, "country") ?? "",
      phone_region: text(form, "phone_region") ?? "",
    },
  });
  if (!data) {
    return { error: errorMessage(error) };
  }

  throw redirect(`/w/${data.workspace.slug}/roles`);
}

export default function NewWorkspace({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const busy = useNavigation().state === "submitting";

  return (
    <AuthCard title="New workspace">
      <p className="mt-2 text-sm text-muted">
        An organization or country that runs its own elections.
      </p>
      <Form method="post" className="mt-6 flex flex-col gap-4">
        <Field label="Name">
          <TextInput
            name="name"
            required
            maxLength={120}
            placeholder="OCHS2010 Alumni"
          />
        </Field>
        <Field label="Address" hint="Lowercase letters, digits and hyphens.">
          <TextInput
            name="slug"
            required
            pattern="[a-z0-9][a-z0-9-]{1,46}[a-z0-9]"
            placeholder="ochs2010-alumni"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Country">
            <TextInput
              name="country"
              required
              maxLength={2}
              defaultValue="NG"
            />
          </Field>
          <Field label="Phone region">
            <Select name="phone_region" defaultValue="NG">
              {loaderData.regions.map((region) => (
                <option key={region} value={region}>
                  {countryName(region)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Button type="submit" disabled={busy}>
          Create workspace
        </Button>
        {actionData?.error && <FormMessage>{actionData.error}</FormMessage>}
        <Link
          to="/"
          className="text-center text-[13px] text-muted hover:text-ink"
        >
          Cancel
        </Link>
      </Form>
    </AuthCard>
  );
}
