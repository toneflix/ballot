// Shared pieces for the screenshot scenarios: starts the API (wrangler dev, local D1) and the built SPA
// (vite preview), signs in through the real sign-in link flow by reading the link from the API's log,
// and captures each screen at desktop and mobile widths.

import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

export const ROOT = new URL('..', import.meta.url).pathname;
export const API_DIR = join(ROOT, 'apps/api');
export const WEB = 'http://localhost:3000';
export const API = 'http://localhost:8787';
export const VIEWPORTS = { desktop: { width: 1280, height: 860 }, mobile: { width: 390, height: 844 } };

/** Runs SQL against the local D1 database. */
export function d1(command) {
  execFileSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'DB', '--local', '--command', command], {
    cwd: API_DIR,
    stdio: 'ignore',
  });
}

/** The API and web servers, plus the API's log for reading sign-in links. */
export class Servers {
  log = '';

  constructor({ apiArgs = [] } = {}) {
    this.api = this.start('pnpm', ['exec', 'wrangler', 'dev', '--port', '8787', ...apiArgs], API_DIR, {
      WRANGLER_SEND_METRICS: 'false',
    });
    this.web = this.start(
      'pnpm',
      ['exec', 'vite', 'preview', '--port', '3000', '--strictPort'],
      join(ROOT, 'apps/web'),
    );
  }

  start(command, args, cwd, env) {
    const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    const append = (chunk) => {
      this.log += chunk;
    };
    child.stdout.on('data', append);
    child.stderr.on('data', append);

    return child;
  }

  async ready() {
    await waitFor(`${API}/health`);
    await waitFor(WEB);
  }

  /** Waits for the sign-in link logged for `email` after log position `from`. */
  async latestLink(email, from = 0) {
    const pattern = new RegExp(`sign-in link for ${email.replaceAll('.', '\\.')}: (\\S+)`, 'g');

    for (let attempt = 0; attempt < 40; attempt++) {
      const match = [...this.log.slice(from).matchAll(pattern)].at(-1);
      if (match) {
        return match[1];
      }
      await sleep(250);
    }

    throw new Error(`No sign-in link logged for ${email}`);
  }

  stop() {
    this.api.kill();
    this.web.kill();
  }
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(url) {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      await fetch(url);
      return;
    } catch {
      await sleep(500);
    }
  }

  throw new Error(`${url} did not start`);
}

/** One browser context per viewport, each writing into its own folder. */
export class Camera {
  static async open(out) {
    const browser = await chromium.launch();
    const views = [];

    for (const [name, viewport] of Object.entries(VIEWPORTS)) {
      const dir = join(out, name);
      mkdirSync(dir, { recursive: true });

      const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
      views.push(new View(name, context, await context.newPage(), dir));
    }

    return new Camera(browser, views);
  }

  constructor(browser, views) {
    this.browser = browser;
    this.views = views;
  }

  async each(step) {
    for (const view of this.views) {
      await step(view);
    }
  }

  async close() {
    await this.browser.close();
  }
}

export class View {
  constructor(name, context, page, dir) {
    this.name = name;
    this.context = context;
    this.page = page;
    this.dir = dir;
  }

  /** Opens a route and waits until the SPA has loaded its data and rendered a heading. */
  async visit(url) {
    await this.page.goto(url.startsWith('http') ? url : `${WEB}${url}`);
    await this.page.locator('h1').first().waitFor();
    await this.page.waitForLoadState('networkidle');
  }

  async shot(file) {
    await this.page.evaluate(() => window.scrollTo(0, 0));

    return this.page.screenshot({ path: join(this.dir, `${file}.png`), fullPage: true });
  }

  async signIn(servers, email, shoot = false) {
    await this.context.clearCookies();
    await this.visit('/sign-in');
    if (shoot) {
      await this.shot('sign-in');
    }

    const from = servers.log.length;
    await this.page.fill('input[name=email]', email);
    await this.page.click('button[type=submit]');
    await this.page.getByText('Check your email').waitFor();
    if (shoot) {
      await this.shot('sign-in-sent');
    }

    await this.visit(await servers.latestLink(email, from));
    if (shoot) {
      await this.shot('verify');
    }

    await this.page.click('button[type=submit]');
    await this.page.waitForURL('**/w/**');
  }
}
