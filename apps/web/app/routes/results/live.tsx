import type { Schemas } from '@ballot/api-client';
import { Form, Link, useNavigation, useOutletContext } from 'react-router';
import { Notice } from '../../components/ui/auth-card';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { EmptyState } from '../../components/ui/empty-state';
import { api, expectData } from '../../lib/api';
import { dateTime, shortHash } from '../../lib/format';
import type { Route } from './+types/live';
import type { ResultsContext } from './layout';
import { OfficeTallies } from './tallies';

export async function clientAction({ params, request }: Route.ClientActionArgs) {
  const receipt = String((await request.formData()).get('receipt') ?? '').slice(0, 40);
  const check = await api
    .POST('/public/elections/{election}/receipt-checks', {
      params: { path: { election: params.election } },
      body: { receipt },
    })
    .then((result) => expectData(result));

  return { check };
}

const RECEIPT_MESSAGES: Record<Schemas['ReceiptCheck']['status'], string> = {
  pending: 'Receipts can be checked once voting closes and the ballot log is published.',
  malformed: 'That does not look like a receipt. It has 12 letters and digits, like 7KQ2-M9XD-4TRB.',
  not_found: 'That receipt is not in the final receipt set. Check it for typos, then tell an umpire.',
  included: 'Your ballot was counted. Its receipt is in the final receipt set, and the proof below checks out.',
};

function CommitmentCard({ latest, base }: { latest: Schemas['SignedCommitment'] | null; base: string }) {
  const commitment = latest?.commitment;

  return (
    <Card className="p-5">
      <h2 className="text-sm font-semibold">
        {commitment?.is_final ? 'Final signed commitment' : 'Latest signed commitment'}
      </h2>
      <p className="mt-1 text-[13px] text-muted">
        Published every 5 minutes while ballots arrive, and once more at close. Anyone can check the ballot log against
        the final one.
      </p>
      {commitment ? (
        <dl className="mt-4 grid grid-cols-3 gap-2">
          {[
            ['Sequence', `#${commitment.sequence}`],
            ['Ballots', commitment.ballot_count.toLocaleString()],
            ['Merkle root', commitment.ballot_root ? shortHash(commitment.ballot_root) : 'At close'],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl bg-canvas px-3 py-2.5">
              <dt className="text-[11px] text-muted">{label}</dt>
              <dd className={`mt-0.5 text-sm font-semibold ${label === 'Merkle root' ? 'font-mono text-[12px]' : ''}`}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-4 rounded-xl bg-canvas px-3 py-3 text-[13px] text-muted">
          The first commitment is signed once ballots arrive.
        </p>
      )}
      {commitment && <p className="mt-3 text-[12px] text-muted">Signed {dateTime(commitment.published_at)}</p>}
      <Link
        to={`${base}/commitments`}
        className="mt-3 inline-block text-[13px] font-medium text-accent-strong hover:underline"
      >
        All commitments →
      </Link>
    </Card>
  );
}

function ReceiptCard({ open, check }: { open: boolean; check: Schemas['ReceiptCheck'] | undefined }) {
  const busy = useNavigation().state === 'submitting';

  return (
    <Card className="p-5">
      <h2 className="text-sm font-semibold">Check your receipt</h2>
      <p className="mt-1 text-[13px] text-muted">
        {open
          ? 'Enter the code you got after voting to confirm your ballot was counted.'
          : 'Opens after voting closes and the ballot log is published.'}
      </p>
      <Form method="post" className="mt-4 flex gap-2">
        <input
          name="receipt"
          required
          autoComplete="off"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX"
          disabled={!open}
          aria-label="Receipt code"
          className="h-10 min-w-0 flex-1 rounded-xl bg-canvas px-3 font-mono text-sm uppercase outline-none placeholder:text-graphite-400 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
        />
        <Button variant="secondary" disabled={!open || busy}>
          {busy ? 'Checking…' : 'Check'}
        </Button>
      </Form>
      {check && (
        <Notice tone={check.status === 'included' ? 'accent' : 'warn'}>{RECEIPT_MESSAGES[check.status]}</Notice>
      )}
      {check?.proof && (
        <p className="mt-2 break-all font-mono text-[11px] text-muted">
          Leaf {shortHash(check.proof.leaf)} · position {check.proof.index + 1} of {check.proof.tree_size} · root{' '}
          {shortHash(check.receipt_root ?? '')}
        </p>
      )}
    </Card>
  );
}

export default function LiveResults({ actionData, params }: Route.ComponentProps) {
  const { overview, results, live } = useOutletContext<ResultsContext>();
  const { election } = overview;
  const base = `/results/${params.election}`;
  const notStarted = election.status === 'nomination' || election.status === 'accreditation';
  const tallies = live.tallies ?? results.tallies;

  return (
    <div className="space-y-4">
      {notStarted ? (
        <EmptyState title="Voting has not started">Results appear here as soon as ballots arrive.</EmptyState>
      ) : tallies && results.definition ? (
        <OfficeTallies definition={results.definition} tallies={tallies} />
      ) : (
        <EmptyState title="Totals appear when voting closes">
          This election shows turnout only while voting is open, so no one can see who is ahead until the count is
          final.
        </EmptyState>
      )}
      {election.status === 'published' && (
        <Notice tone="accent">
          {overview.election.mock ? 'Mock election' : 'Official'}: {overview.signature_count} umpires checked the final
          count against its signed commitment.
        </Notice>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <CommitmentCard latest={results.latest} base={base} />
        <ReceiptCard open={overview.final_sequence !== null} check={actionData?.check} />
      </div>
    </div>
  );
}
