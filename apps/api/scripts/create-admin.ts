/**
 * Creates a super admin, or gives an existing person the role. Safe to run again.
 *
 *   pnpm admin:create --email you@example.org --name "Your Name" [--remote]
 *
 * ADMIN_EMAIL and ADMIN_NAME are used when the options are left out. Without --remote it writes to the local database.
 */
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { UuidV7 } from '../../../packages/adapters-cloudflare/src/uuid-v7';
import { sqlLiteral } from './sample-data';

const { values } = parseArgs({
  // pnpm forwards the `--` separator when one is typed.
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: {
    email: { type: 'string', default: process.env.ADMIN_EMAIL },
    name: { type: 'string', default: process.env.ADMIN_NAME },
    remote: { type: 'boolean', default: false },
  },
});

const email = z.email().max(320).safeParse(values.email?.trim().toLowerCase());
if (!email.success) {
  console.error('Give a valid email: pnpm admin:create --email you@example.org --name "Your Name"');
  process.exit(1);
}

const ids = new UuidV7();
const now = sqlLiteral(new Date().toISOString());
const person = sqlLiteral(email.data);
const name = sqlLiteral(values.name?.trim().slice(0, 120) || 'System Admin');

const statements = [
  `INSERT INTO users (id, email, name, sample, created_at)
   VALUES (${sqlLiteral(ids.next())}, ${person}, ${name}, 0, ${now}) ON CONFLICT DO NOTHING;`,
  `INSERT INTO role_assignments (id, user_id, role, scope_type, created_at)
   SELECT ${sqlLiteral(ids.next())}, id, 'super_admin', 'system', ${now} FROM users WHERE email = ${person}
   ON CONFLICT DO NOTHING;`,
];

execFileSync(
  'pnpm',
  [
    'exec',
    'wrangler',
    'd1',
    'execute',
    'DB',
    values.remote ? '--remote' : '--local',
    '--yes',
    '--command',
    statements.join('\n'),
  ],
  { stdio: ['ignore', 'ignore', 'inherit'] },
);

console.log(`${email.data} is a super admin. Sign in at the app's /sign-in page with this address.`);
