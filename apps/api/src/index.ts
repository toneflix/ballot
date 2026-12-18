import { createWorkerApp } from './app';
import { buildServices } from './container';
import type { Bindings } from './env';
import { dispatchQueue } from './queues';

export { BallotBox } from '@ballot/adapters-cloudflare';

const app = createWorkerApp(buildServices);

export default {
  fetch: app.fetch,
  queue: dispatchQueue,
  async scheduled(_controller: ScheduledController, env: Bindings) {
    const purged = await buildServices(env).purgeExpiredSignIns.execute();
    console.log(`Purged ${purged.sessions} sessions and ${purged.links} sign-in links.`);
  },
} satisfies ExportedHandler<Bindings>;
