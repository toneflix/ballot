// Captures the mock election and reset screens.
// Run `pnpm db:migrate && pnpm db:seed && pnpm --filter @ballot/web build` first.
// Pass a folder name for the output, for example `node scripts/screenshots-mock.mjs mock-elections`.

import { join } from 'node:path';
import { Camera, d1, ROOT, Servers } from './screenshot-harness.mjs';

const OUT = join(ROOT, 'docs/screenshots', process.argv[2] ?? 'latest');
const WORKSPACE = '/w/ochs2010-alumni';
const EXCO = '0193f000-0000-7000-8000-000000000201';

d1('DELETE FROM sign_in_links');

const servers = new Servers();

async function runMock({ page, visit, shot }) {
  await visit(`${WORKSPACE}/elections`);
  await page.getByText('+ Mock election').click();
  await shot('mock-new');

  await visit(`${WORKSPACE}/elections/${EXCO}`);
  await shot('mock-from-election-button');
  await page.getByRole('link', { name: 'Try as a mock' }).click();
  await page.getByText('Try this election as a mock').waitFor();
  await shot('mock-from-election');
  await page.fill('input[name=title]', 'Mock election');

  await page.getByRole('button', { name: 'Create mock election' }).click();
  await page.waitForURL('**/mock');
  const base = page.url().replace(/\/mock$/, '');
  const id = base.split('/').at(-1);

  await page.getByRole('button', { name: 'Cast ballots' }).click();
  await page.getByText(/\d+ ballots cast\./).waitFor();
  await shot('mock-controls');

  await visit(`/results/${id}`);
  await shot('mock-results');
  await visit(`/vote/${id}`);
  await shot('mock-vote');
  await visit(`${WORKSPACE}/elections`);
  await shot('mock-list');

  return base;
}

try {
  await servers.ready();

  const camera = await Camera.open(OUT);
  await camera.each(async (view) => {
    const screen = { page: view.page, visit: (url) => view.visit(url), shot: (file) => view.shot(file) };

    await view.signIn(servers, 'owner@ochs2010.test');
    const election = await runMock(screen);

    await view.signIn(servers, 'admin@ballot.test');
    await view.visit(`${election}/settings`);
    await view.shot('reset-election');
    await view.page.fill('input[name=confirmation]', 'Mock election');
    await view.page.getByRole('button', { name: 'Reset election' }).click();
    await view.page.getByText('Election reset to draft.').waitFor();
    await view.shot('reset-election-done');

    await view.visit(`${WORKSPACE}/settings`);
    await view.shot('reset-workspace');
    await view.visit('/system/reset');
    await view.shot('reset-system');
  });
  await camera.close();
} finally {
  servers.stop();
}
