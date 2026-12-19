import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  // The registry fixture stands in for the admin track's 0101 migration until it is on main.
  const migrations = [...(await readD1Migrations('./migrations')), ...(await readD1Migrations('./test/fixtures'))].sort(
    (a, b) => a.name.localeCompare(b.name),
  );

  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            ENVIRONMENT: 'test',
            APP_URL: 'http://app.test',
            RESULT_SIGNING_KEY: 'test-signing-key-of-at-least-32-bytes',
            NOTIFICATIONS_MODE: 'inline',
          },
        },
      }),
    ],
    test: {
      setupFiles: ['./test/setup.ts'],
    },
  };
});
