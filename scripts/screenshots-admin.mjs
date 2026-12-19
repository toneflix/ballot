// Captures the milestone 2 and 3 screens: elections, the ballot editor, voter list, roles and settings, the
// voter registry, a sample import from upload to commit, and the new workspace form.
// Run `pnpm db:migrate && pnpm db:seed && pnpm --filter @ballot/web build` first.
// Pass a folder name for the output, for example `node scripts/screenshots-admin.mjs milestone-2-3`.

import { join } from 'node:path';
import { Camera, d1, ROOT, Servers } from './screenshot-harness.mjs';

const OUT = join(ROOT, 'docs/screenshots', process.argv[2] ?? 'latest');
const WORKSPACE = '/w/ochs2010-alumni';
const EXCO = `${WORKSPACE}/elections/0193f000-0000-7000-8000-000000000201`;
const SAMPLE_IMPORT = `Full name,Email,Phone,Member no,House
Adaeze Okafor,adaeze.okafor@example.com,0803 555 0101,OCHS-10-101,Blue
Bayo Adeyemi,bayo.adeyemi@example,0803 555 0102,OCHS-10-102,Green
,chidi@example.com,0803 555 0103,OCHS-10-103,Red
Sample Member 2,member2@example.com,0803 000 0002,OCHS-10-002,Green
Adaeze Okafor,adaeze.okafor@example.com,0803 555 0101,,Blue
Emeka Nwosu,emeka.nwosu@example.com,,OCHS-10-104,Yellow
`;

// Local data only: clears sign-in links so repeated runs stay under the hourly link limit.
d1('DELETE FROM sign_in_links');

const servers = new Servers();

try {
  await servers.ready();

  const camera = await Camera.open(OUT);
  await camera.each(async (view) => {
    await view.signIn(servers, 'admin@ballot.test');
    await view.visit('/workspaces/new');
    await view.shot('workspace-new');

    await view.signIn(servers, 'owner@ochs2010.test');
    await view.visit(`${WORKSPACE}/elections`);
    await view.shot('elections');

    for (const [path, file] of [
      ['', 'election-ballot'],
      ['/voters', 'election-voters'],
      ['/roles', 'election-roles'],
      ['/settings', 'election-settings'],
    ]) {
      await view.visit(`${EXCO}${path}`);
      await view.shot(file);
    }
    await view.visit(`${WORKSPACE}/roles`);
    await view.shot('workspace-roles');
    await view.visit(`${WORKSPACE}/settings`);
    await view.shot('workspace-settings');
    await view.visit(`${WORKSPACE}/registry`);
    await view.shot('registry');

    const { page } = view;
    await page.setInputFiles('input[name=file]', {
      name: `members-${view.name}.csv`,
      mimeType: 'text/csv',
      buffer: Buffer.from(SAMPLE_IMPORT),
    });
    await page.click('button:has-text("Upload and map columns")');
    await page.getByText('Match your columns').waitFor();
    await view.shot('import-mapping');
    await page.click('button:has-text("Check rows")');
    await page.getByText('Ready to review').waitFor({ timeout: 60_000 });
    await page.waitForLoadState('networkidle');
    await view.shot('import-review');
    await page.click('button:has-text("Import members")');
    await page.getByText('Import finished').waitFor({ timeout: 60_000 });
    await view.shot('import-finished');
  });
  await camera.close();

  console.log(`Screenshots written to ${OUT}`);
} finally {
  servers.stop();
}
