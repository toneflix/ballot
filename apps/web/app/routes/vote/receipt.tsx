import { useState } from 'react';
import { Link } from 'react-router';
import { Button, buttonClass } from '../../components/ui/button';
import { VoterNotice, VoterScreen } from '../../components/voter/voter-screen';
import { voterJourney } from '../../lib/voter';
import type { Route } from './+types/receipt';

export const meta: Route.MetaFunction = () => [{ title: 'Your vote is in · Toneflix Ballot' }];

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  return { receipt: voterJourney.takeReceipt(params.election) };
}

/** Draws the receipt code on a canvas and downloads it as a PNG. */
function saveAsImage(receipt: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 420;
  const context = canvas.getContext('2d');
  if (!context) {
    return;
  }

  context.fillStyle = '#151515';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#9a9a9a';
  context.font = '28px "Geist Variable", sans-serif';
  context.fillText('Ballot receipt code', 64, 120);
  context.fillStyle = '#ffffff';
  context.font = '600 72px "Geist Mono Variable", monospace';
  context.fillText(receipt, 64, 220);
  context.fillStyle = '#f0602b';
  context.font = '26px "Geist Variable", sans-serif';
  context.fillText('Shows your vote was counted, not who you chose.', 64, 320);

  const link = document.createElement('a');
  link.download = `ballot-receipt-${receipt}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function Tick() {
  return (
    <div className="mx-auto mb-6 grid size-24 place-items-center rounded-full bg-accent/20">
      <div className="grid size-18 place-items-center rounded-full bg-accent shadow-button">
        <svg viewBox="0 0 16 16" className="size-8 text-white" fill="none" aria-hidden="true">
          <path
            d="M3.5 8.5l3 3 6-7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
}

export default function Receipt({ loaderData, params }: Route.ComponentProps) {
  const { receipt } = loaderData;
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (receipt) {
      await navigator.clipboard.writeText(receipt);
      setCopied(true);
    }
  };

  return (
    <VoterScreen
      hero={<Tick />}
      title={<span className="block text-center">Your vote is in</span>}
      subtitle={
        <span className="block text-center">Thanks for voting. Keep this code so you can check it was counted.</span>
      }
    >
      {receipt ? (
        <section className="rounded-2xl bg-white p-5 shadow-card">
          <p className="text-xs text-muted">Receipt code</p>
          <p className="mt-2 font-mono text-[28px] font-semibold tracking-wider">{receipt}</p>
          <p className="mt-1 text-xs text-muted">We'll only show this once, so save it before you go.</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="soft" onClick={copy}>
              {copied ? 'Copied' : 'Copy'}
            </Button>
            <Button variant="soft" onClick={() => saveAsImage(receipt)}>
              Save as image
            </Button>
          </div>
        </section>
      ) : (
        <VoterNotice>
          We only show your receipt code once. If you didn't save it, don't worry, your vote still counts.
        </VoterNotice>
      )}
      <ol className="mt-6 flex flex-col gap-3 text-[13px] leading-relaxed text-graphite-700">
        <li className="flex gap-3">
          <span className="font-semibold text-accent-strong">1</span>
          When voting closes, enter this code on the results page to see that your vote was counted.
        </li>
        <li className="flex gap-3">
          <span className="font-semibold text-accent-strong">2</span>
          It doesn't show who you voted for, so nobody can use it to find out.
        </li>
      </ol>
      <Link to={`/results/${params.election}`} className={`${buttonClass('secondary')} mt-6 w-full`}>
        See live results
      </Link>
    </VoterScreen>
  );
}
