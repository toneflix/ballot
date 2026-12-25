import { Form, redirect } from 'react-router';
import { AuthCard } from '../components/ui/auth-card';
import { PlainButton } from '../components/ui/button';
import { api, expectData } from '../lib/api';
import type { Route } from './+types/workspaces';

export const meta: Route.MetaFunction = () => [{ title: 'Your workspaces · Toneflix Ballot' }];

/** Opens the user's first workspace. */
export async function clientLoader() {
  const { user, permissions } = expectData(await api.GET('/me'));
  const workspaces = expectData(await api.GET('/workspaces', { params: { query: { limit: 1 } } }));

  const first = workspaces.items[0];
  if (first) {
    throw redirect(`/w/${first.slug}`);
  }
  if (permissions.includes('assign_system_roles')) {
    throw redirect('/system');
  }

  return { user };
}

export default function Workspaces({ loaderData }: Route.ComponentProps) {
  return (
    <AuthCard title="No workspaces yet">
      <p className="mt-2 text-sm text-muted">
        {loaderData.user.name}, you're not in a workspace yet. Ask whoever runs your elections to add you.
      </p>
      <Form method="post" action="/sign-out" className="mt-6">
        <PlainButton type="submit" className="text-sm font-medium text-accent-strong hover:underline">
          Sign out
        </PlainButton>
      </Form>
    </AuthCard>
  );
}
