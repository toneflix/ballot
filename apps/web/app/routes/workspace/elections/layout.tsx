import { Link } from 'react-router';
import { PendingOutlet } from '../../../components/shell/pending-outlet';
import { MockBadge, StatusBadge } from '../../../components/ui/badge';
import { buttonClass } from '../../../components/ui/button';
import { PageHeader } from '../../../components/ui/page-header';
import { Tabs } from '../../../components/ui/tabs';
import { api, expectData } from '../../../lib/api';
import type { ElectionContext } from '../../../lib/election';
import { statusLabel } from '../../../lib/format';
import { workspaceViews } from '../../../lib/workspace';
import type { Route } from './+types/layout';

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const [workspaceView, view] = await Promise.all([
    workspaceViews.load(params.workspace),
    api
      .GET('/elections/{election}', {
        params: { path: { election: params.election } },
      })
      .then(expectData),
  ]);

  return {
    workspace: workspaceView.workspace,
    workspacePermissions: workspaceView.permissions,
    view,
  };
}

export const meta: Route.MetaFunction = ({ loaderData }) => [
  {
    title: `${loaderData?.view.election.title ?? 'Election'} · Toneflix Ballot`,
  },
];

export default function ElectionLayout({ loaderData }: Route.ComponentProps) {
  const { workspace, workspacePermissions, view } = loaderData;
  const { election, permissions } = view;
  const base = `/w/${workspace.slug}/elections/${election.id}`;
  const tabs = [
    { label: 'Offices and candidates', to: base, end: true },
    ...(permissions.includes('view_voter_list') ? [{ label: 'Voter list', to: `${base}/voters` }] : []),
    { label: 'Roles', to: `${base}/roles` },
    ...(permissions.includes('run_nominations') ? [{ label: 'Nominations', to: `${base}/nominations` }] : []),
    ...(permissions.includes('view_participation') ? [{ label: 'Umpire console', to: `${base}/umpire` }] : []),
    { label: 'Results', to: `${base}/results` },
    ...(election.mock && permissions.includes('open_close_election')
      ? [{ label: 'Mock controls', to: `${base}/mock` }]
      : []),
    ...(permissions.includes('edit_ballot') ? [{ label: 'Settings', to: `${base}/settings` }] : []),
  ];
  const context: ElectionContext = { view, workspace, workspacePermissions };

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Link to={`/w/${workspace.slug}/elections`} className="hover:text-ink">
              Elections
            </Link>
            <span>/</span>
            <span>{election.title}</span>
          </>
        }
        title={election.title}
        actions={
          <>
            {!election.mock && workspacePermissions.includes('create_election') && (
              <Link to={`${base}/new-mock`} className={buttonClass('secondary')}>
                Try as a mock
              </Link>
            )}
            {election.mock && <MockBadge />}
            <StatusBadge status={election.status} label={statusLabel(election.status)} />
          </>
        }
      />
      <Tabs items={tabs} />
      <PendingOutlet scope="tab" context={context} />
    </>
  );
}
