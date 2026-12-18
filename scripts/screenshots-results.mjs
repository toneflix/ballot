// Captures the milestone 6 screens: live and official results, the ballot log with the in-browser check,
// commitments, receipt checks, branding, the admin results page with the umpire sign-off, and the audit log.
// Starts from a fresh local database, opens the sample exco election and casts sample ballots through the
// development-only fixture worker. Run `pnpm --filter @ballot/web build` first.
// Pass a folder name for the output, for example `node scripts/screenshots-results.mjs milestone-6`.

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { API, API_DIR, Camera, d1, ROOT, Servers, sleep } from './screenshot-harness.mjs';

const OUT = join(ROOT, 'docs/screenshots', process.argv[2] ?? 'latest');
const EXCO = '0193f000-0000-7000-8000-000000000201';
const WORKSPACE = 'ochs2010-alumni';
const LOGO = join(tmpdir(), 'ochs-logo.svg');

writeFileSync(
  LOGO,
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="#0b3d5c"/>' +
    '<text x="32" y="40" font-family="Georgia" font-size="22" fill="#fff" text-anchor="middle">OC</text></svg>',
);

function resetDatabase() {
  if (!existsSync(join(API_DIR, '.dev.vars'))) {
    copyFileSync(join(API_DIR, '.dev.vars.example'), join(API_DIR, '.dev.vars'));
  }
  rmSync(join(API_DIR, '.wrangler/state'), { recursive: true, force: true });
  execFileSync('pnpm', ['db:migrate'], { cwd: ROOT, stdio: 'ignore' });
  execFileSync('pnpm', ['db:seed'], { cwd: ROOT, stdio: 'ignore' });

  const now = Date.now();
  const iso = (offsetHours) => new Date(now + offsetHours * 3_600_000).toISOString();
  d1(`UPDATE elections SET status = 'open', opens_at = '${iso(-6)}', closes_at = '${iso(4)}' WHERE id = '${EXCO}'`);
}

async function castSample(count, seed) {
  const response = await fetch(`${API}/__fixtures/ballots?election=${EXCO}&count=${count}&seed=${seed}`);
  const body = response.ok ? await response.json() : null;
  if (!body?.receipt) {
    throw new Error(`The fixture worker did not cast ballots (${response.status}). Is ENVIRONMENT=development set?`);
  }

  return body.receipt;
}

const runResultsCron = () => fetch(`${API}/__scheduled?cron=${encodeURIComponent('*/5 * * * *')}`);

resetDatabase();

const servers = new Servers({ apiArgs: ['scripts/fixture-worker.ts', '--test-scheduled'] });

try {
  await servers.ready();

  const receipt = await castSample(142, 7);
  await runResultsCron();
  await castSample(42, 11);
  await runResultsCron();

  const camera = await Camera.open(OUT);
  const [desktop] = camera.views;

  await camera.each(async (view) => {
    await view.visit(`/results/${EXCO}`);
    await view.shot('results-live');
    await view.visit(`/results/${EXCO}/commitments`);
    await view.shot('commitments-interim');
    await view.visit(`/results/${EXCO}/ballots`);
    await view.shot('ballot-log-before-close');
  });

  await desktop.signIn(servers, 'owner@ochs2010.test');
  await desktop.visit(`/w/${WORKSPACE}/settings/branding`);
  await desktop.shot('branding-default');
  await desktop.page.setInputFiles('input[name=logo]', LOGO);
  await desktop.page.waitForLoadState('networkidle');

  const ocean = desktop.page.getByRole('button', { name: /Ocean blue/ });
  await ocean.click();
  await ocean.and(desktop.page.locator('[aria-pressed=true]')).waitFor();
  await desktop.shot('branding-ocean');

  await camera.each(async (view) => {
    await view.visit(`/results/${EXCO}`);
    await view.shot('results-live-ocean');
  });

  await desktop.visit(`/w/${WORKSPACE}/settings/branding`);

  const graphite = desktop.page.getByRole('button', { name: /Graphite and orange/ });
  await graphite.click();
  await graphite.and(desktop.page.locator('[aria-pressed=true]')).waitFor();

  await desktop.signIn(servers, 'manager@ochs2010.test');
  await desktop.visit(`/w/${WORKSPACE}/elections/${EXCO}/results`);
  await desktop.shot('election-results-open');
  await desktop.page.getByRole('button', { name: /close voting/i }).click();
  await desktop.page.waitForLoadState('networkidle');
  await sleep(500);
  await desktop.visit(`/w/${WORKSPACE}/elections/${EXCO}/results`);
  await desktop.shot('election-results-closed');

  await camera.each(async (view) => {
    await view.visit(`/results/${EXCO}`);
    await view.shot('results-closed');
  });

  for (const umpire of ['umpire1@ochs2010.test', 'umpire2@ochs2010.test']) {
    await desktop.signIn(servers, umpire);
    await desktop.visit(`/w/${WORKSPACE}/elections/${EXCO}/results`);
    await desktop.shot(umpire.startsWith('umpire1') ? 'election-results-umpire' : 'election-results-second-umpire');
    await desktop.page.getByRole('button', { name: 'Sign the final count' }).click();
    await desktop.page.waitForLoadState('networkidle');
    await sleep(500);
  }

  await desktop.visit(`/w/${WORKSPACE}/elections/${EXCO}/results`);
  await desktop.shot('election-results-published');

  await camera.each(async (view) => {
    await view.visit(`/results/${EXCO}`);
    await view.shot('results-official');

    await view.page.fill('input[name=receipt]', receipt);
    await view.page.getByRole('button', { name: 'Check' }).click();
    await view.page.getByText('Your ballot was counted').waitFor();
    await view.shot('receipt-check');

    await view.visit(`/results/${EXCO}/ballots`);
    await view.page.getByRole('button', { name: 'Verify in my browser' }).click();
    await view.page.getByText('Everything checks out').waitFor({ timeout: 60_000 });
    await view.shot('ballot-log-verified');

    await view.visit(`/results/${EXCO}/commitments`);
    await view.shot('commitments-final');
  });

  await camera.each(async (view) => {
    await view.signIn(servers, 'owner@ochs2010.test');
    await view.visit(`/w/${WORKSPACE}/audit`);
    await view.page.getByRole('button', { name: 'Verify chain' }).click();
    await view.page.waitForLoadState('networkidle');
    await sleep(500);
    await view.shot('audit-log');
  });

  await camera.close();
  console.log(`Screenshots written to ${OUT}`);
} finally {
  servers.stop();
}
