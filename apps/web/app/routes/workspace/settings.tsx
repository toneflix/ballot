import { EmptyState } from '../../components/ui/empty-state';
import { PageHeader } from '../../components/ui/page-header';
import type { Route } from './+types/settings';

export const meta: Route.MetaFunction = () => [{ title: 'Settings · Ballot' }];

export default function Settings() {
  return (
    <>
      <PageHeader title="Settings" />
      <EmptyState title="Workspace settings are coming next">
        Name, country, logo and colour scheme will be editable here.
      </EmptyState>
    </>
  );
}
