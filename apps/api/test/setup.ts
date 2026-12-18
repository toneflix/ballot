import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { sampleDataSql } from '../scripts/sample-data';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
await env.DB.batch(sampleDataSql().map((sql) => env.DB.prepare(sql)));
