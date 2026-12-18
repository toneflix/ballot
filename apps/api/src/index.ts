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
    const services = buildServices(env);
    const purged = await services.purgeExpiredSignIns.execute();
    const voterSecrets = await services.voting.purgeExpiredVoterSecrets.execute();
    console.log(
      `Purged ${purged.sessions} sessions, ${purged.links} sign-in links, ${voterSecrets.challenges} codes and ${voterSecrets.passes} voter passes.`,
    );
  },
} satisfies ExportedHandler<Bindings>;
