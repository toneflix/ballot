import { EmptyState } from '../../components/ui/empty-state';
import { PageHeader } from '../../components/ui/page-header';
import type { Route } from './+types/roles';

export const meta: Route.MetaFunction = () => [{ title: 'Roles · Ballot' }];

export default function Roles() {
  return (
    <>
      <PageHeader title="Roles" />
      <EmptyState title="Role management is coming next">
        Assigning owners, admins, registrars and election roles will happen here.
      </EmptyState>
    </>
  );
}
