import { Link, redirect } from 'react-router';
import { AuthCard, Notice } from '../components/ui/auth-card';
import { ResetForm } from '../components/ui/reset-card';
import { api, expectData } from '../lib/api';
import { errorMessage, text } from '../lib/forms';
import { workspaceViews } from '../lib/workspace';
import type { Route } from './+types/system-reset';

const CONFIRMATION = 'reset everything';

export const meta: Route.MetaFunction = () => [{ title: 'Reset the system · Toneflix Ballot' }];

export async function clientLoader() {
  const availability = await api.GET('/system/resets').then((result) => expectData(result));
  if (!availability.allowed) {
    throw redirect('/workspaces');
  }

  return { enabled: availability.enabled };
}

export async function clientAction({ request }: Route.ClientActionArgs) {
  const form = await request.formData();
  const { error } = await api.POST('/system/reset', { body: { confirmation: text(form, 'confirmation') ?? '' } });
  if (error) {
    return { error: errorMessage(error) };
  }

  workspaceViews.clear();
  throw redirect('/workspaces/new');
}

export default function SystemReset({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <AuthCard title="Reset the system">
      <p className="mt-2 mb-6 text-sm text-muted">
        This deletes every workspace, election, vote, member and upload, and starts the audit log again. Only people
        with a system role keep their accounts. You can't undo this.
      </p>
      {loaderData.enabled ? (
        <ResetForm confirmation={CONFIRMATION} action="Reset everything" error={actionData?.error} />
      ) : (
        <Notice tone="warn">
          Resets are turned off. To turn them on, set the variable RESETS_ENABLED to 1 on the API Worker.
        </Notice>
      )}
      <Link to="/workspaces" className="mt-6 block text-center text-[13px] text-muted hover:text-ink">
        Back to the app
      </Link>
    </AuthCard>
  );
}
