import type { ApiClient } from '@ballot/api-client';
import { useMemo } from 'react';
import {
  type ClientLoaderFunctionArgs,
  type MetaFunction,
  NavLink,
  useLoaderData,
  useParams,
  useRevalidator,
} from 'react-router';
import { BrandedLayout } from '../../components/shell/branded-layout';
import { PendingOutlet } from '../../components/shell/pending-outlet';
import { Badge, MockBadge } from '../../components/ui/badge';
import { api, expectPublic } from '../../lib/api';
import { shortDate } from '../../lib/format';
import { type LiveState, useLiveResults } from '../../lib/live-results';

export interface ResultsContext {
  overview: Awaited<ReturnType<typeof load>>['overview'];
  results: Awaited<ReturnType<typeof load>>['results'];
  live: LiveState;
}

/** Shared by the browser loader and, in SSR builds, the server loader. */
export async function load(client: ApiClient, electionId: string) {
  const path = { election: electionId };
  const [overview, results] = await Promise.all([
    client.GET('/public/elections/{election}/overview', { params: { path } }).then((r) => expectPublic(r)),
    client.GET('/public/elections/{election}/results', { params: { path } }).then((r) => expectPublic(r)),
  ]);

  return { overview, results };
}

/** Typed by hand: SSR builds route through the .ssr.tsx wrapper, so no generated route types exist for this file there. */
export const clientLoader = ({ params }: ClientLoaderFunctionArgs) => load(api, params.election ?? '');

export const meta: MetaFunction<typeof clientLoader> = ({ loaderData }) => [
  {
    title: loaderData ? `${loaderData.overview.election.title} · Results` : 'Results · Toneflix Ballot',
  },
];

function StatusBadge({ status, official }: { status: string; official: boolean }) {
  if (official) {
    return <Badge tone="dark">Official result</Badge>;
  }
  if (status === 'open') {
    return (
      <Badge tone="dark" dot>
        Live · still voting
      </Badge>
    );
  }
  if (status === 'published') {
    return <Badge tone="dark">Signed by umpires</Badge>;
  }
  if (status === 'closed') {
    return <Badge tone="dark">Voting closed · waiting for umpires</Badge>;
  }

  return <Badge tone="dark">Voting not open yet</Badge>;
}

const TABS = [
  { to: '', label: 'Results' },
  { to: 'ballots', label: 'All ballots' },
  { to: 'commitments', label: 'Signed counts' },
];

export default function ResultsLayout() {
  const params = useParams();
  const { overview, results } = useLoaderData<typeof clientLoader>();
  const { election } = overview;
  const revalidator = useRevalidator();
  const initial = useMemo(
    () => ({
      ballotCount: results.ballot_count,
      tallies: results.tallies,
      latestSequence: results.latest?.commitment.sequence ?? null,
      closed: election.status === 'closed' || election.status === 'published',
      connected: false,
    }),
    [results, election.status],
  );
  const live = useLiveResults(election.id, initial, election.status === 'open', revalidator.revalidate);
  const eligible = overview.eligible;
  const turnout = eligible ? Math.round((live.ballotCount / eligible) * 100) : null;
  const base = `/results/${params.election}`;

  return (
    <BrandedLayout
      branding={overview.branding}
      badge={
        <span className="flex shrink-0 flex-wrap justify-end gap-2">
          {election.mock && <MockBadge />}
          <StatusBadge status={election.status} official={election.status === 'published' && !election.mock} />
        </span>
      }
      header={
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{election.title}</h1>
            <p className="mt-2 text-[13px] text-white/60">
              {election.status === 'nomination' || election.status === 'accreditation'
                ? `Voting opens ${shortDate(election.opens_at)}`
                : `Voting ${election.status === 'open' ? 'closes' : 'closed'} ${shortDate(election.closed_at ?? election.closes_at)}`}
            </p>
          </div>
          <div className="w-full max-w-xs">
            <div className="flex items-baseline justify-between text-[12px] text-white/60">
              <span>Turnout</span>
              <span>
                {turnout !== null && <span className="mr-1 text-2xl font-semibold text-white">{turnout}%</span>}
                {live.ballotCount.toLocaleString()}
                {eligible ? ` of ${eligible.toLocaleString()}` : ' ballots'}
              </span>
            </div>
            {turnout !== null && (
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${turnout}%` }} />
              </div>
            )}
          </div>
        </div>
      }
    >
      <nav className="mb-4 flex gap-1 rounded-xl bg-white p-1 shadow-card sm:inline-flex">
        {TABS.map((tab) => (
          <NavLink
            key={tab.label}
            to={tab.to ? `${base}/${tab.to}` : base}
            end
            className={({ isActive, isPending }) =>
              `flex-1 whitespace-nowrap rounded-lg px-4 py-2 text-center text-[13px] font-medium ${
                isActive ? 'bg-graphite-950 text-white' : isPending ? 'bg-canvas text-ink' : 'text-muted hover:text-ink'
              }`
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <PendingOutlet scope="tab" context={{ overview, results, live } satisfies ResultsContext} />
    </BrandedLayout>
  );
}
