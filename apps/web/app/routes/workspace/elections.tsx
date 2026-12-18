import { EmptyState } from '../../components/ui/empty-state';
import { PageHeader } from '../../components/ui/page-header';
import type { Route } from './+types/elections';

export const meta: Route.MetaFunction = () => [{ title: 'Elections · Ballot' }];

export default function Elections() {
  return (
    <>
      <PageHeader title="Elections" />
      <EmptyState title="No elections to manage yet">
        Creating and editing elections, offices and candidates is coming next.
      </EmptyState>
    </>
  );
}
