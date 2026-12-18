import { EmptyState } from '../../components/ui/empty-state';
import { PageHeader } from '../../components/ui/page-header';
import type { Route } from './+types/audit';

export const meta: Route.MetaFunction = () => [{ title: 'Audit log · Ballot' }];

export default function AuditLog() {
  return (
    <>
      <PageHeader title="Audit log" />
      <EmptyState title="Audit log viewer is coming soon">
        Every sign-in and admin action is already recorded in a tamper-evident log.
      </EmptyState>
    </>
  );
}
