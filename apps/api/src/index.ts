import { createWorkerApp } from './app';
import { buildServices } from './container';
import type { Bindings } from './env';
import { dispatchQueue } from './queues';

export { BallotBox } from '@ballot/adapters-cloudflare';

const app = createWorkerApp(buildServices);

/** The triggers in wrangler.jsonc. */
const CRONS = {
  purge: '17 3 * * *',
  elections: '*/5 * * * *',
};

export default {
  fetch: app.fetch,
  queue: dispatchQueue,
  async scheduled(controller: ScheduledController, env: Bindings) {
    const services = buildServices(env);

    switch (controller.cron) {
      case CRONS.elections: {
        const opened = await services.scheduledOpening.openDue(new Date());
        const closed = await services.scheduledResults.closeDue(new Date());
        const committed = await services.scheduledResults.commitOpen();
        const cleaned = await services.cleanStorage.execute();
        console.log(
          `Opened ${opened} elections, closed ${closed} and signed ${committed} interim commitments. Cleaned up ${cleaned} stored items.`,
        );
        break;
      }
      case CRONS.purge: {
        const purged = await services.purgeExpiredSignIns.execute();
        const voterSecrets = await services.voting.purgeExpiredVoterSecrets.execute();
        console.log(
          `Purged ${purged.sessions} sessions, ${purged.links} sign-in links, ${voterSecrets.challenges} codes and ${voterSecrets.passes} voter passes.`,
        );
        break;
      }
      default:
        console.warn(`No job for cron ${controller.cron}.`);
    }
  },
} satisfies ExportedHandler<Bindings>;
