import type { Schemas } from '@ballot/api-client';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardHeader } from '../../components/ui/card';
import { PageHeader } from '../../components/ui/page-header';
import { api, expectData } from '../../lib/api';
import { actionLabel } from '../../lib/audit';
import { dateTime, shortHash } from '../../lib/format';
import { workspaceViews } from '../../lib/workspace';
import type { Route } from './+types/audit';

const PAGE_SIZE = 50;
const FILTER_ELECTIONS = 100;

export const meta: Route.MetaFunction = () => [{ title: 'Audit log · Toneflix Ballot' }];

export async function clientLoader({ params, request }: Route.ClientLoaderArgs) {
  const { workspace } = await workspaceViews.load(params.workspace);
  const search = new URL(request.url).searchParams;
  const target = search.get('election') ?? undefined;
  const cursor = search.get('cursor') ?? undefined;

  const [events, elections] = await Promise.all([
    api
      .GET('/workspaces/{workspace}/audit-events', {
        params: {
          path: { workspace: workspace.id },
          query: { limit: PAGE_SIZE, cursor, target },
        },
      })
      .then(expectData),
    api
      .GET('/workspaces/{workspace}/elections', {
        params: {
          path: { workspace: workspace.id },
          query: { limit: FILTER_ELECTIONS },
        },
      })
      .then(expectData),
  ]);

  return { workspace, events, elections: elections.items, target };
}

type ChainState =
  | { kind: 'idle' }
  | { kind: 'running'; checked: number }
  | { kind: 'intact'; checked: number }
  | { kind: 'broken'; checked: number; seq: number }
  | { kind: 'failed' };

/** Walks the hash chain slice by slice through the API and reports where, if anywhere, it breaks. */
function ChainCheck({ workspaceId }: { workspaceId: string }) {
  const [state, setState] = useState<ChainState>({ kind: 'idle' });
  const active = useRef(true);

  useEffect(() => {
    active.current = true;

    return () => {
      active.current = false;
    };
  }, []);

  async function walk(): Promise<ChainState> {
    let after: number | null = 0;
    let checked = 0;

    while (after !== null) {
      const { data }: { data?: Schemas['AuditChainCheck'] } = await api.GET('/workspaces/{workspace}/audit-chain', {
        params: { path: { workspace: workspaceId }, query: { after } },
      });
      if (!data) {
        return { kind: 'failed' };
      }

      checked += data.checked;
      if (data.broken_at !== null) {
        return { kind: 'broken', checked, seq: data.broken_at };
      }
      if (!active.current) {
        return { kind: 'idle' };
      }

      after = data.next_after;
      setState({ kind: 'running', checked });
    }

    return { kind: 'intact', checked };
  }

  async function run() {
    setState({ kind: 'running', checked: 0 });

    const result = await walk().catch((): ChainState => ({ kind: 'failed' }));
    if (active.current) {
      setState(result);
    }
  }

  return (
    <Card className="mb-6 flex flex-wrap items-center justify-between gap-4 p-5">
      <div>
        <h2 className="text-sm font-semibold">Has anything been changed?</h2>
        <p className="mt-1 text-[13px] text-muted">
          {state.kind === 'idle' && 'Check that nobody has edited or removed anything from this log.'}
          {state.kind === 'running' && `Checking… ${state.checked.toLocaleString()} so far.`}
          {state.kind === 'intact' &&
            `All good. We checked ${state.checked.toLocaleString()} events and none were changed.`}
          {state.kind === 'broken' && `Something was changed at event #${state.seq}. Tell the system admin.`}
          {state.kind === 'failed' && "The check didn't finish. Try again."}
        </p>
      </div>
      <div className="flex items-center gap-3">
        {state.kind === 'intact' && (
          <Badge tone="accent" dot>
            Intact
          </Badge>
        )}
        {state.kind === 'broken' && (
          <Badge tone="warn" dot>
            Broken
          </Badge>
        )}
        <Button variant="secondary" onClick={run} pending={state.kind === 'running'}>
          {state.kind === 'running' ? 'Checking…' : 'Check the log'}
        </Button>
      </div>
    </Card>
  );
}

function targetName(event: Schemas['AuditEvent'], elections: Schemas['ElectionSummary'][]): string {
  const election = event.target_type === 'election' && elections.find((item) => item.id === event.target_id);

  return election ? election.title : event.target_type.replace(/_/g, ' ');
}

export default function AuditLog({ loaderData }: Route.ComponentProps) {
  const { workspace, events, elections, target } = loaderData;
  const [, setSearch] = useSearchParams();

  return (
    <>
      <PageHeader eyebrow="Everything people have done here" title="Audit log" />
      <ChainCheck key={workspace.id} workspaceId={workspace.id} />

      <Card className="overflow-hidden">
        <CardHeader
          title="Events"
          action={
            <select
              aria-label="Filter by election"
              value={target ?? ''}
              onChange={(event) => setSearch(event.target.value ? { election: event.target.value } : {})}
              className="h-9 rounded-lg bg-canvas px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <option value="">All events</option>
              {target && !elections.some((election) => election.id === target) && (
                <option value={target}>Selected election</option>
              )}
              {elections.map((election) => (
                <option key={election.id} value={election.id}>
                  {election.title}
                </option>
              ))}
            </select>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[13px]">
            <thead className="text-[11px] text-muted">
              <tr>
                <th className="px-5 py-2.5 font-medium">#</th>
                <th className="px-5 py-2.5 font-medium">When</th>
                <th className="px-5 py-2.5 font-medium">Who</th>
                <th className="px-5 py-2.5 font-medium">What</th>
                <th className="px-5 py-2.5 font-medium">About</th>
                <th className="px-5 py-2.5 font-medium">Hash</th>
              </tr>
            </thead>
            <tbody>
              {events.items.map((event) => (
                <tr key={event.id} className="border-t border-canvas">
                  <td className="px-5 py-3 font-mono text-[12px] text-muted">{event.seq}</td>
                  <td className="px-5 py-3 whitespace-nowrap text-muted">{dateTime(event.occurred_at)}</td>
                  <td className="px-5 py-3">{event.actor_name ?? 'System'}</td>
                  <td className="px-5 py-3 font-medium">{actionLabel(event.action)}</td>
                  <td className="px-5 py-3 text-muted capitalize">{targetName(event, elections)}</td>
                  <td className="px-5 py-3 font-mono text-[12px] text-muted" title={event.hash}>
                    {shortHash(event.hash)}
                  </td>
                </tr>
              ))}
              {events.items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-muted">
                    Nothing has happened here yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {events.next_cursor && (
          <div className="border-t border-canvas px-5 py-3">
            <button
              type="button"
              onClick={() =>
                setSearch((search) => {
                  search.set('cursor', events.next_cursor ?? '');
                  return search;
                })
              }
              className="text-[13px] font-medium text-accent-strong hover:underline"
            >
              Older events →
            </button>
          </div>
        )}
      </Card>
    </>
  );
}
