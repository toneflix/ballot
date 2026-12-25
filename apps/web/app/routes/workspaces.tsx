import { Form, redirect } from 'react-router';
import { AuthCard } from '../components/ui/auth-card';
import { PlainButton } from '../components/ui/button';
import { api, expectData } from '../lib/api';
import type { Route } from './+types/workspaces';

export const meta: Route.MetaFunction = () => [{ title: 'Your workspaces · Toneflix Ballot' }];

/** Opens the user's first workspace. */
export async function clientLoader() {
  const { user } = expectData(await api.GET('/me'));
  const workspaces = expectData(await api.GET('/workspaces', { params: { query: { limit: 1 } } }));

  const first = workspaces.items[0];
  if (first) {
    throw redirect(`/w/${first.slug}`);
  }

  return { user };
}

export default function Workspaces({ loaderData }: Route.ComponentProps) {
  return (
    <AuthCard title="No workspaces yet">
      <p className="mt-2 text-sm text-muted">
        {loaderData.user.name}, you have not been added to a workspace. Ask a workspace owner or the system admin to add
        you.
      </p>
      <Form method="post" action="/sign-out" className="mt-6">
        <PlainButton type="submit" className="text-sm font-medium text-accent-strong hover:underline">
          Sign out
        </PlainButton>
      </Form>
    </AuthCard>
  );
}
