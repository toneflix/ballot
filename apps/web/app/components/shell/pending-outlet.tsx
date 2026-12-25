import { Outlet } from 'react-router';
import { useDelayed, usePendingPage } from '../../lib/pending';
import { PageSkeleton, TabSkeleton } from '../ui/skeleton';

/**
 * An outlet that swaps its page for a skeleton while a followed link loads. `scope` says which
 * changes this layout covers: whole pages, or only its own tabs.
 */
export function PendingOutlet({ scope, context }: { scope: 'page' | 'tab'; context?: unknown }) {
  const page = usePendingPage();
  const loading = useDelayed(page?.scope === scope);

  return (
    <>
      {loading && (scope === 'tab' ? <TabSkeleton /> : <PageSkeleton pathname={page?.pathname} />)}
      <div hidden={loading}>
        <Outlet context={context} />
      </div>
    </>
  );
}
