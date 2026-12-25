import { Form, Link, useNavigation, useSearchParams } from 'react-router';
import { AuthCard, Notice } from '../components/ui/auth-card';

import { Button } from '../components/ui/button';
import { api } from '../lib/api';
import { signInReturn } from '../lib/sign-in-return';
import type { Route } from './+types/sign-in';

export const meta: Route.MetaFunction = () => [{ title: 'Sign in · Toneflix Ballot' }];

export async function clientAction({ request }: Route.ClientActionArgs) {
  const email = String((await request.formData()).get('email') ?? '').trim();
  const { response } = await api.POST('/auth/sign-in-links', {
    body: { email },
  });
  signInReturn.remember(new URL(request.url).searchParams.get('next'));

  return { sent: response.status === 202, invalid: response.status === 422 };
}

export default function SignIn({ actionData }: Route.ComponentProps) {
  const [params] = useSearchParams();
  const submitting = useNavigation().state === 'submitting';

  if (actionData?.sent) {
    return (
      <AuthCard title="Check your email">
        <p className="mt-2 text-sm text-muted">
          If you have an account, your sign-in link is on its way. Use it soon, because it doesn't last long.
        </p>
        <Link
          to={{ search: params.toString() }}
          reloadDocument
          className="mt-6 inline-block text-sm font-medium text-accent-strong hover:underline"
        >
          Use a different email
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Sign in to Toneflix Ballot">
      <p className="mt-2 text-sm text-muted">
        This is for the people running an election. To vote, use the link your organizers sent you.
      </p>
      {params.has('next') && <Notice tone="warn">Sign in and we'll take you back to that page.</Notice>}
      {actionData?.invalid && <Notice tone="warn">That email doesn't look right. Check it and try again.</Notice>}
      {actionData && !actionData.sent && !actionData.invalid && (
        <Notice tone="warn">We couldn't send your link. Try again in a moment.</Notice>
      )}
      <Form method="post" className="mt-6 flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">
          Email
          <input
            type="email"
            name="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            className="h-11 rounded-xl bg-canvas px-3.5 text-sm font-normal outline-none ring-accent/40 placeholder:text-graphite-400 focus:ring-2"
          />
        </label>
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Sending…' : 'Email me a sign-in link'}
        </Button>
      </Form>
    </AuthCard>
  );
}
