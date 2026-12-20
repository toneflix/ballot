import { AuthCard, Notice } from "../components/ui/auth-card";
import {
  Form,
  Link,
  redirect,
  useNavigation,
  useSearchParams,
} from "react-router";

import { Button } from "../components/ui/button";
import type { Route } from "./+types/verify";
import { api } from "../lib/api";

export const meta: Route.MetaFunction = () => [
  { title: "Confirm sign-in · Toneflix Ballot" },
];

export async function clientAction({ request }: Route.ClientActionArgs) {
  const token = String((await request.formData()).get("token") ?? "");
  const { response } = await api.POST("/auth/sessions", { body: { token } });
  if (response.status === 201) {
    throw redirect("/");
  }

  return { failed: true };
}

/** Signing in takes a button press, so link scanners that open the email link cannot use it up. */
export default function Verify({ actionData }: Route.ComponentProps) {
  const [params] = useSearchParams();
  const token = params.get("token");
  const submitting = useNavigation().state !== "idle";

  if (actionData?.failed || !token) {
    return (
      <AuthCard title="This link has expired">
        <Notice tone="warn">
          Sign-in links work once and expire soon after they are sent.
        </Notice>
        <Link
          to="/sign-in"
          className="mt-6 inline-block text-sm font-medium text-accent-strong hover:underline"
        >
          Request a new link
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Confirm sign-in">
      <p className="mt-2 text-sm text-muted">
        Continue to sign in on this device.
      </p>
      <Form method="post" className="mt-6 flex flex-col">
        <input type="hidden" name="token" value={token} />
        <Button type="submit" disabled={submitting}>
          Continue to Toneflix Ballot
        </Button>
      </Form>
    </AuthCard>
  );
}
