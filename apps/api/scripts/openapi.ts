import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp, OPENAPI_INFO } from '../src/app';

const target = fileURLToPath(new URL('../../../packages/api-client/openapi.json', import.meta.url));

const app = createApp(() => {
  throw new Error('Services are not available while generating the contract.');
});

const document = app.getOpenAPI31Document(OPENAPI_INFO);

writeFileSync(target, `${JSON.stringify(document, null, 2)}\n`);
console.log(`Wrote ${target}`);
