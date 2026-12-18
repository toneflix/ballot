import { EmptyState } from '../../components/ui/empty-state';
import { PageHeader } from '../../components/ui/page-header';
import type { Route } from './+types/registry';

export const meta: Route.MetaFunction = () => [{ title: 'Voter registry · Ballot' }];

export default function Registry() {
  return (
    <>
      <PageHeader title="Voter registry" />
      <EmptyState title="The registry is empty">Importing members from CSV, Excel or VCF is coming next.</EmptyState>
    </>
  );
}
