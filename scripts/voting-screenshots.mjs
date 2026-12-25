// Captures the accreditation, nomination and ballot screens at desktop and mobile widths.
// Uses its own local D1 and Durable Object state in .wrangler/voting-shots, so it never touches dev data.
// Builds sample voters, offices and candidates, drives voters through the real API (codes are read
// from the log-only notifier), then visits each screen. Run `pnpm --filter @ballot/web build` first.
// Usage: node scripts/voting-screenshots.mjs milestone-4-5

import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = new URL('..', import.meta.url).pathname;
const API_DIR = join(ROOT, 'apps/api');
const STATE = join(ROOT, '.wrangler/voting-shots');
const OUT = join(ROOT, 'docs/screenshots', process.argv[2] ?? 'latest');
const WEB = 'http://localhost:3000';
const API = 'http://localhost:8787';
const VIEWPORTS = { desktop: { width: 1280, height: 860 }, mobile: { width: 390, height: 844 } };

const WORKSPACE = '0193f000-0000-7000-8000-000000000101';
const EXCO = '0193f000-0000-7000-8000-000000000201';
const NOMINATIONS = '0193f000-0000-7000-8000-000000000202';
const NOW = new Date().toISOString();
const LATER = new Date(Date.now() + 3 * 86400000).toISOString();

const sql = (value) => (value === null ? 'NULL' : typeof value === 'number' ? String(value) : `'${value}'`);
const insert = (table, row) =>
  `INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(sql).join(', ')});`;

/** Sample voters, offices and candidates for the 2026 exco election and a nominations election. */
function sampleSql() {
  const statements = [
    // The seed's own ballot and members share contacts with the voters below.
    ...['candidates', 'offices', 'voter_list_entries', 'members'].map((table) => `DELETE FROM ${table};`),
    `UPDATE elections SET status = 'open', closes_at = '${LATER}' WHERE id = '${EXCO}';`,
    `UPDATE elections SET status = 'nomination', title = '2027 exco election' WHERE id = '${NOMINATIONS}';`,
    insert('nomination_settings', {
      election_id: NOMINATIONS,
      who: 'listed_voters',
      seconders_required: 2,
      per_person_per_office: 1,
      allow_self: 0,
      show_public: 1,
      opens_at: null,
      closes_at: LATER,
      updated_at: NOW,
    }),
    // The sample manager is assigned to the exco election only, so it also gets this one.
    insert('role_assignments', {
      id: 'assignment-nominations-manager',
      user_id: '0193f000-0000-7000-8000-000000000306',
      role: 'election_manager',
      scope_type: 'election',
      scope_id: NOMINATIONS,
      created_at: NOW,
    }),
  ];

  for (let n = 1; n <= 40; n++) {
    const member = `member-${n}`;
    const noContact = n === 4;
    statements.push(
      insert('members', {
        id: member,
        workspace_id: WORKSPACE,
        full_name: `Sample Member ${n}`,
        email: noContact ? null : `member${n}@example.com`,
        phone: noContact || n % 3 === 0 ? null : `+234803000${String(n).padStart(4, '0')}`,
        external_ref: `OCHS-10-${200 + n}`,
        sample: 1,
        created_at: NOW,
      }),
    );
    for (const election of [EXCO, NOMINATIONS]) {
      statements.push(
        insert('voter_list_entries', {
          id: `entry-${election.slice(-3)}-${n}`,
          election_id: election,
          member_id: member,
          status: 'listed',
          created_at: NOW,
        }),
      );
    }
  }

  const offices = [
    ['President', ['A', 'B', 'C']],
    ['Vice President', ['D', 'E']],
    ['General Secretary', ['F', 'G']],
    ['Treasurer', ['H', 'I']],
  ];
  offices.forEach(([title, letters], position) => {
    for (const election of [EXCO, NOMINATIONS]) {
      const office = `office-${election.slice(-3)}-${position}`;
      statements.push(
        insert('offices', {
          id: office,
          election_id: election,
          title,
          seats: 1,
          allow_abstain: 1,
          position,
          created_at: NOW,
        }),
      );
      if (election === EXCO) {
        statements.push(
          ...letters.map((letter, index) =>
            insert('candidates', {
              id: `candidate-${letter}`,
              election_id: EXCO,
              office_id: office,
              name: `Candidate ${letter}`,
              position: index,
              created_at: NOW,
            }),
          ),
        );
      }
    }
  });

  return statements.join('\n');
}

function wrangler(args) {
  execFileSync('pnpm', ['exec', 'wrangler', ...args, '--persist-to', STATE], { cwd: API_DIR, stdio: 'ignore' });
}

function prepareDatabase() {
  rmSync(STATE, { recursive: true, force: true });
  wrangler(['d1', 'migrations', 'apply', 'DB', '--local']);

  const files = {
    seed: execFileSync('pnpm', ['exec', 'tsx', 'scripts/seed.ts'], {
      cwd: API_DIR,
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
    sample: sampleSql(),
  };
  mkdirSync(STATE, { recursive: true });
  writeFileSync(join(STATE, 'seed.sql'), files.seed);
  writeFileSync(join(STATE, 'sample.sql'), files.sample);

  wrangler(['d1', 'execute', 'DB', '--local', '--file', join(STATE, 'seed.sql')]);
  // The registry tables come from the admin track's 0101 migration, or from the test fixture where it is absent.
  try {
    wrangler(['d1', 'execute', 'DB', '--local', '--command', 'SELECT 1 FROM members LIMIT 1']);
  } catch {
    wrangler(['d1', 'execute', 'DB', '--local', '--file', join(API_DIR, 'test/fixtures/0101_registry_fixture.sql')]);
  }
  wrangler(['d1', 'execute', 'DB', '--local', '--file', join(STATE, 'sample.sql')]);
}

let apiLog = '';

function start(command, args, cwd, capture = false) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (capture) {
    child.stdout.on('data', (chunk) => {
      apiLog += chunk;
    });
    child.stderr.on('data', (chunk) => {
      apiLog += chunk;
    });
  }

  return child;
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(url) {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      await fetch(url);
      return;
    } catch {
      await pause(500);
    }
  }
  throw new Error(`${url} did not start`);
}

/** The last value the log-only notifier printed after `prefix`. */
async function logged(prefix) {
  const pattern = new RegExp(`${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: (\\S+)`, 'g');
  for (let attempt = 0; attempt < 40; attempt++) {
    const match = [...apiLog.matchAll(pattern)].at(-1);
    if (match) {
      return match[1];
    }
    await pause(250);
  }
  throw new Error(`Nothing logged for ${prefix}`);
}

async function call(path, { pass, body, method = body ? 'POST' : 'GET' } = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(pass ? { 'X-Voter-Pass': pass } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    throw new Error(`${method} ${path} answered ${response.status}: ${await response.text()}`);
  }

  return { response, json: response.status === 204 ? null : await response.json() };
}

/** Confirms a sample voter by email code and returns their voter pass. */
async function accredit(election, n, purpose = 'vote') {
  apiLog = '';
  const email = `member${n}@example.com`;
  const { json: sent } = await call(`/public/elections/${election}/codes`, { body: { contact: email, purpose } });
  const code = await logged(`access code for ${email}`);
  const { response } = await call(`/public/codes/${sent.challenge_id}/verify`, { body: { code } });

  return /ballot_voter_pass=([^;]+)/.exec(response.headers.get('set-cookie') ?? '')?.[1];
}

async function castBallots() {
  const picks = [
    ['candidate-A', 'candidate-D', 'candidate-F', 'candidate-H'],
    ['candidate-B', 'candidate-D', null, 'candidate-I'],
    ['candidate-A', 'candidate-E', 'candidate-G', 'candidate-H'],
  ];
  const offices = [0, 1, 2, 3].map((position) => `office-${EXCO.slice(-3)}-${position}`);

  for (const [index, n] of [1, 3, 9].entries()) {
    const pass = await accredit(EXCO, n);
    const choices = offices.map((office, at) => ({ office_id: office, candidate_id: picks[index][at] }));
    await call(`/public/elections/${EXCO}/ballots`, { pass, body: { choices } });
  }
  await accredit(EXCO, 12);
  await accredit(EXCO, 15);
}

async function submitIdReview() {
  const form = new FormData();
  form.set('full_name', 'Sample Member 4');
  form.set('member_ref', 'OCHS-10-204');
  form.set('photo', new Blob([placeholderId()], { type: 'image/png' }), 'id.png');
  const response = await fetch(`${API}/public/elections/${EXCO}/id-reviews`, { method: 'POST', body: form });
  if (!response.ok) {
    throw new Error(`ID review answered ${response.status}`);
  }
}

/** A plain grey PNG standing in for an ID photo. */
function placeholderId() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAFCAIAAADtz9qMAAAAEklEQVR4nGP48ePHf3TA8P8/ADtbBzS8rqXCAAAAAElFTkSuQmCC',
    'base64',
  );
}

/** Nominations at each stage on the board, and the nominee link for one of them. */
async function makeNominations() {
  const office = `office-${NOMINATIONS.slice(-3)}-0`;
  const nominate = async (nominator, nominee, reason, seconders, accept) => {
    const pass = await accredit(NOMINATIONS, nominator, 'nominate');
    apiLog = '';
    const { json } = await call(`/public/elections/${NOMINATIONS}/nominations`, {
      pass,
      body: { office_id: office, nominee_member_id: `member-${nominee}`, reason },
    });
    const invite = await logged(`nomination notice for member${nominee}@example.com`);
    for (const seconder of seconders) {
      await call(`/public/nominations/${json.id}/seconds`, {
        method: 'POST',
        pass: await accredit(NOMINATIONS, seconder, 'nominate'),
      });
    }
    if (accept) {
      const token = new URL(invite).searchParams.get('token');
      await call('/public/nomination-invitations/answer', {
        body: { token, accept: true, statement: 'Ready to serve the set.' },
      });
    }

    return { id: json.id, invite };
  };

  const reason =
    'Has organised every reunion since 2015 and kept the welfare fund honest. Our set needs that steadiness at the top.';
  await nominate(5, 21, 'Ran the 2024 reunion committee and delivered on budget.', [6, 7], true);
  await nominate(8, 33, 'Served two terms as financial secretary without a query.', [10, 11], true);
  const waiting = await nominate(12, 40, 'Known for fairness and showing up for everyone.', [13], false);
  const fresh = await nominate(15, 25, reason, [16, 17], false);

  return { waiting, fresh };
}

async function signIn(page, email) {
  apiLog = '';
  await page.goto(`${WEB}/sign-in`);
  await page.fill('input[name=email]', email);
  await page.click('button[type=submit]');
  await page.getByText('Check your email').waitFor();
  await page.goto(await logged(`sign-in link for ${email}`));
  await page.click('button[type=submit]');
  await page.waitForURL('**/w/**');
}

async function visit(page, url) {
  await page.goto(url);
  await page.locator('h1').first().waitFor();
  await page.waitForLoadState('networkidle');
}

prepareDatabase();

const api = start(
  'pnpm',
  [
    'exec',
    'wrangler',
    'dev',
    '--port',
    '8787',
    '--persist-to',
    STATE,
    '--var',
    'ENVIRONMENT:development',
    '--var',
    `APP_URL:${WEB}`,
    '--var',
    'NOTIFICATIONS_MODE:inline',
  ],
  API_DIR,
  true,
);
const web = start('pnpm', ['exec', 'vite', 'preview', '--port', '3000', '--strictPort'], join(ROOT, 'apps/web'));

try {
  await waitFor(`${API}/health`);
  await waitFor(WEB);

  await castBallots();
  await submitIdReview();
  const nominations = await makeNominations();

  const browser = await chromium.launch();
  for (const [name, viewport] of Object.entries(VIEWPORTS)) {
    const dir = join(OUT, name);
    mkdirSync(dir, { recursive: true });

    const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: WEB });
    const page = await context.newPage();
    const shot = (file) => page.screenshot({ path: join(dir, `${file}.png`), fullPage: true });

    const voter = name === 'desktop' ? 20 : 22;
    await visit(page, `${WEB}/vote/${EXCO}`);
    await shot('01-accredit');
    apiLog = '';
    await page.fill('input[name=contact]', `member${voter}@example.com`);
    await page.click('button[type=submit]');
    await page.waitForURL('**/code/**');
    await page.locator('h1').waitFor();
    const code = await logged(`access code for member${voter}@example.com`);
    await page.locator('input[name=code]').fill(code.slice(0, 3));
    await shot('02-code');
    await page.locator('input[name=code]').fill(code);
    await page.click('button[type=submit]');
    await page.waitForURL('**/ballot');
    await page.locator('fieldset').first().waitFor();
    await page.getByText('Candidate A', { exact: true }).click();
    await shot('03-ballot');
    await page.getByText('Candidate E', { exact: true }).click();
    await page.getByText('Candidate F', { exact: true }).click();
    await page.locator('fieldset').nth(3).getByText('Abstain').click();
    await page.getByRole('button', { name: 'Check my choices' }).click();
    await shot('04-ballot-review');
    await page.getByRole('button', { name: 'Cast my vote' }).click();
    await page.waitForURL('**/receipt');
    await page.locator('h1').waitFor();
    await shot('05-receipt');
    await visit(page, `${WEB}/vote/${EXCO}/ballot`);
    await shot('06-already-voted');

    await visit(page, `${WEB}/vote/${EXCO}/id-review`);
    await shot('07-id-review');

    const nominator = name === 'desktop' ? 30 : 31;
    await context.clearCookies();
    const pass = await accredit(NOMINATIONS, nominator, 'nominate');
    await context.addCookies([{ name: 'ballot_voter_pass', value: pass, url: WEB }]);
    await visit(page, `${WEB}/vote/${NOMINATIONS}/nominate`);
    await page.getByPlaceholder('Start typing a name').fill('Sample Member 2');
    await page.getByText('On the voter list').first().waitFor();
    await shot('08-nominate');
    await visit(page, `${WEB}/vote/${NOMINATIONS}/nominations/${nominations.fresh.id}?new=1`);
    await shot('09-nomination-sent');
    await visit(page, `${WEB}/vote/${NOMINATIONS}/nominations/${nominations.waiting.id}`);
    await shot('10-second');
    await visit(page, nominations.fresh.invite);
    await shot('11-nominee-accept');

    await context.clearCookies();
    await signIn(page, 'umpire1@ochs2010.test');
    await visit(page, `${WEB}/w/ochs2010-alumni/elections/${EXCO}/umpire`);
    await page.locator('table').first().waitFor();
    await shot('12-umpire-console');

    await context.clearCookies();
    await signIn(page, 'manager@ochs2010.test');
    await visit(page, `${WEB}/w/ochs2010-alumni/elections/${NOMINATIONS}/nominations`);
    await page.locator('table').first().waitFor();
    await shot('13-nominations-board');

    await context.close();
  }
  await browser.close();
  console.log(`Screenshots written to ${OUT}`);
} finally {
  api.kill();
  web.kill();
}
