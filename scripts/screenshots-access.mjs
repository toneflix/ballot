// Captures the access screens: people, custom roles and single permissions in a workspace, on an election and
// system-wide, plus what a super admin sees in a workspace.
// Run `pnpm db:migrate && pnpm db:seed && pnpm --filter @ballot/web build` first.
// Pass a folder name for the output, for example `node scripts/screenshots-access.mjs rbac`.

import { join } from 'node:path';
import { Camera, d1, ROOT, Servers } from './screenshot-harness.mjs';

const OUT = join(ROOT, 'docs/screenshots', process.argv[2] ?? 'latest');
const WORKSPACE = '/w/ochs2010-alumni';
const EXCO = `${WORKSPACE}/elections/0193f000-0000-7000-8000-000000000201`;

// Local data only: clears sign-in links and earlier custom access so repeated runs start the same.
d1('DELETE FROM sign_in_links');
d1('DELETE FROM role_assignments WHERE role IS NULL');
d1('DELETE FROM custom_role_permissions');
d1('DELETE FROM custom_roles');

const servers = new Servers();

async function createRole(page, name, level, description, permissions) {
  await page.fill('input[name=name]', name);
  await page.fill('input[name=description]', description);
  await page.selectOption('select[name=scope_type]', level);
  for (const permission of permissions) {
    await page.check(`input[value=${permission}]`);
  }
  await page.click('button:has-text("Create role")');
  await page.getByText(name).first().waitFor();
}

async function giveAccess(page, email, name, access) {
  await page.fill('input[name=email]', email);
  await page.fill('input[name=name]', name);
  await page.selectOption('select[name=access]', access);
  await page.click('button:has-text("Give access")');
  await page.getByText('Done. They have access now.').waitFor();
}

try {
  await servers.ready();

  const camera = await Camera.open(OUT);
  const [first] = camera.views;

  await first.signIn(servers, 'admin@ballot.test');
  await first.visit('/system/roles');
  await createRole(first.page, 'Tally watcher', 'election', 'Follows counts for the press desk.', ['watch_tallies']);
  await first.visit(`${WORKSPACE}/roles/custom`);
  await createRole(first.page, 'Ballot editor', 'election', 'Keeps offices and candidates up to date.', [
    'edit_ballot',
    'run_nominations',
  ]);
  await first.visit(`${WORKSPACE}/roles`);
  await giveAccess(first.page, 'helper@ochs2010.test', 'Sample Helper', 'permission:run_imports');

  await camera.each(async (view) => {
    if (view !== first) {
      await view.signIn(servers, 'admin@ballot.test');
    }

    for (const [path, file] of [
      ['/system', 'system-people'],
      ['/system/roles', 'system-roles'],
      [`${WORKSPACE}/roles`, 'workspace-people'],
      [`${WORKSPACE}/roles/custom`, 'workspace-roles'],
      [`${EXCO}/roles`, 'election-access'],
      [WORKSPACE, 'super-admin-overview'],
      [`${WORKSPACE}/settings`, 'super-admin-settings'],
    ]) {
      await view.visit(path);
      await view.shot(file);
    }

    await view.visit(`${WORKSPACE}/roles/custom`);
    await view.page.click('a:has-text("Edit")');
    await view.page.getByText('Edit role').waitFor();
    await view.shot('edit-role');
  });
  await camera.close();

  console.log(`Screenshots written to ${OUT}`);
} finally {
  servers.stop();
}
