// Captures the app's screens at desktop and mobile widths into docs/screenshots/.
// Starts the API (wrangler dev, local D1) and the built SPA (vite preview), signs in through the real
// sign-in link flow by reading the link from the API's log, then visits each screen.
// Run `pnpm db:migrate && pnpm db:seed && pnpm --filter @ballot/web build` first.
// Pass a folder name for the output, for example `node scripts/screenshots.mjs milestone-1`.

import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = join(ROOT, 'docs/screenshots', process.argv[2] ?? 'latest');
const WEB = 'http://localhost:3000';
const VIEWPORTS = { desktop: { width: 1280, height: 860 }, mobile: { width: 390, height: 844 } };

let apiLog = '';

function start(command, args, cwd, env = {}) {
  const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (chunk) => {
    apiLog += chunk;
  });
  child.stderr.on('data', (chunk) => {
    apiLog += chunk;
  });

  return child;
}

async function waitFor(url) {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error(`${url} did not start`);
}

async function latestLink(email) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const match = [...apiLog.matchAll(new RegExp(`sign-in link for ${email.replace('.', '\\.')}: (\\S+)`, 'g'))].at(-1);
    if (match) {
      return match[1];
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No sign-in link logged for ${email}`);
}

/** Opens a route and waits until the SPA has loaded its data and rendered a heading. */
async function visit(page, url) {
  await page.goto(url);
  await page.locator('h1').first().waitFor();
  await page.waitForLoadState('networkidle');
}

async function signIn(page, email, shot) {
  apiLog = '';
  await visit(page, `${WEB}/sign-in`);
  await shot?.('sign-in');
  await page.fill('input[name=email]', email);
  await page.click('button[type=submit]');
  await page.getByText('Check your email').waitFor();
  await shot?.('sign-in-sent');
  await visit(page, await latestLink(email));
  await shot?.('verify');
  await page.click('button[type=submit]');
  await page.waitForURL('**/w/**');
}

// Local data only: clears sign-in links so repeated runs stay under the hourly link limit.
execFileSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'DB', '--local', '--command', 'DELETE FROM sign_in_links'], {
  cwd: join(ROOT, 'apps/api'),
  stdio: 'ignore',
});

const api = start('pnpm', ['exec', 'wrangler', 'dev', '--port', '8787'], join(ROOT, 'apps/api'), {
  WRANGLER_SEND_METRICS: 'false',
});
const web = start('pnpm', ['exec', 'vite', 'preview', '--port', '3000', '--strictPort'], join(ROOT, 'apps/web'));

try {
  await waitFor('http://localhost:8787/health');
  await waitFor(WEB);

  const browser = await chromium.launch();
  for (const [name, viewport] of Object.entries(VIEWPORTS)) {
    const dir = join(OUT, name);
    mkdirSync(dir, { recursive: true });

    const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
    const page = await context.newPage();
    const shot = (file) => page.screenshot({ path: join(dir, `${file}.png`), fullPage: true });

    await signIn(page, 'admin@ballot.test', shot);
    await visit(page, `${WEB}/w/ochs2010-alumni`);
    await shot('overview-super-admin');

    if (name === 'mobile') {
      await page.click('details.sticky > summary');
      await shot('mobile-menu');
    } else {
      await page.click('aside details > summary');
      await shot('workspace-switcher');
    }

    await context.clearCookies();
    await signIn(page, 'owner@ochs2010.test');
    await visit(page, `${WEB}/w/ochs2010-alumni`);
    await shot('overview-owner');
    await visit(page, `${WEB}/w/ochs2010-alumni/elections`);
    await shot('elections-placeholder');

    await context.clearCookies();
    await signIn(page, 'umpire1@ochs2010.test');
    await visit(page, `${WEB}/w/ochs2010-alumni`);
    await shot('overview-umpire');

    await context.close();
  }
  await browser.close();
  console.log(`Screenshots written to ${OUT}`);
} finally {
  api.kill();
  web.kill();
}
