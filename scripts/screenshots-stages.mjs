// Captures the stage controls on an election page: what is missing, the confirm step and each open stage.
// Run `pnpm db:migrate && pnpm db:seed && pnpm --filter @ballot/web build` first.
// Pass a folder name for the output, for example `node scripts/screenshots-stages.mjs election-stages`.

import { join } from 'node:path';
import { Camera, d1, ROOT, Servers } from './screenshot-harness.mjs';

const OUT = join(ROOT, 'docs/screenshots', process.argv[2] ?? 'latest');
const WORKSPACE = '/w/ochs2010-alumni';
const EXCO = '0193f000-0000-7000-8000-000000000201';

const servers = new Servers();

/** Puts the sample election back in draft with a voting window that starts tomorrow. */
function resetElection() {
  const day = 24 * 60 * 60 * 1000;
  const at = (days) => new Date(Date.now() + days * day).toISOString();

  d1('DELETE FROM sign_in_links');
  d1(`UPDATE elections SET status = 'draft', opens_at = '${at(1)}', closes_at = '${at(3)}' WHERE id = '${EXCO}'`);
  d1(`DELETE FROM nomination_settings WHERE election_id = '${EXCO}'`);
}

try {
  await servers.ready();

  const camera = await Camera.open(OUT);
  await camera.each(async (view) => {
    const { page } = view;
    const press = (name) => page.getByRole('button', { name }).click();

    resetElection();
    await view.signIn(servers, 'owner@ochs2010.test');

    await view.visit(`${WORKSPACE}/elections/${EXCO}`);
    await view.shot('stages-draft');

    await press('Open check-in');
    await view.shot('stages-confirm');
    await press('Open check-in');
    await page.getByText('Opens by itself on').waitFor();
    await view.shot('stages-check-in');

    await press('Open voting');
    await view.shot('stages-open-early');
    await press('Open voting');
    await page.getByText("the ballot can't be changed").waitFor();
    await view.shot('stages-voting-open');

    await view.visit(`${WORKSPACE}/elections`);
    await page.getByText('+ New election').click();
    await page.fill('input[name=title]', 'Branch election');
    await press('Create election');
    await page.getByText("What's next").waitFor();
    await view.shot('stages-missing');
  });
  await camera.close();
} finally {
  servers.stop();
}
