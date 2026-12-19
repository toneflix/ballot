// Captures the milestone 1 screens (sign-in, overviews per role, workspace switcher) into docs/screenshots/.
// Run `pnpm db:migrate && pnpm db:seed && pnpm --filter @ballot/web build` first.
// Pass a folder name for the output, for example `node scripts/screenshots.mjs milestone-1`.

import { join } from 'node:path';
import { Camera, d1, ROOT, Servers } from './screenshot-harness.mjs';

const OUT = join(ROOT, 'docs/screenshots', process.argv[2] ?? 'latest');

// Local data only: clears sign-in links so repeated runs stay under the hourly link limit.
d1('DELETE FROM sign_in_links');

const servers = new Servers();

try {
  await servers.ready();

  const camera = await Camera.open(OUT);
  await camera.each(async (view) => {
    await view.signIn(servers, 'admin@ballot.test', true);
    await view.visit('/w/ochs2010-alumni');
    await view.shot('overview-super-admin');

    if (view.name === 'mobile') {
      await view.page.click('details.sticky > summary');
      await view.shot('mobile-menu');
    } else {
      await view.page.click('aside details > summary');
      await view.shot('workspace-switcher');
    }

    await view.signIn(servers, 'owner@ochs2010.test');
    await view.visit('/w/ochs2010-alumni');
    await view.shot('overview-owner');
    await view.visit('/w/ochs2010-alumni/elections');
    await view.shot('elections-placeholder');

    await view.signIn(servers, 'umpire1@ochs2010.test');
    await view.visit('/w/ochs2010-alumni');
    await view.shot('overview-umpire');
  });
  await camera.close();

  console.log(`Screenshots written to ${OUT}`);
} finally {
  servers.stop();
}
