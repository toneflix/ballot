import type { OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { resolveElection } from '../http/public-election';
import { registerAccessRoutes } from './access';
import { registerAccreditationRoutes } from './accreditation';
import { registerAuditRoutes } from './audit';
import { registerAuthRoutes } from './auth';
import { registerBallotRoutes } from './ballots';
import { registerBrandingRoutes } from './branding';
import { registerElectionRoutes } from './elections';
import { registerElectionVoterRoutes } from './elections-voters';
import { registerHealthRoutes } from './health';
import { registerMeRoutes } from './me';
import { registerMockElectionRoutes } from './mock-elections';
import { registerNominationRoutes } from './nominations';
import { registerRegistryRoutes } from './registry';
import { registerRegistryImportRoutes } from './registry-imports';
import { registerResetRoutes } from './resets';
import { registerResultsRoutes } from './results';
import { registerWorkspaceRoutes } from './workspaces';
import { registerWorkspaceRoleRoutes } from './workspaces-roles';

/** Every route module. Each feature track adds its own module and one line here. */
export function registerRoutes(app: OpenAPIHono<AppEnv>) {
  app.use('/public/elections/:election/*', resolveElection);

  registerHealthRoutes(app);
  registerAuthRoutes(app);
  registerMeRoutes(app);
  registerWorkspaceRoutes(app);
  registerWorkspaceRoleRoutes(app);
  registerAccessRoutes(app);
  registerElectionRoutes(app);
  registerElectionVoterRoutes(app);
  registerRegistryRoutes(app);
  registerRegistryImportRoutes(app);
  registerAuditRoutes(app);
  registerResultsRoutes(app);
  registerBrandingRoutes(app);
  registerAccreditationRoutes(app);
  registerBallotRoutes(app);
  registerNominationRoutes(app);
  registerMockElectionRoutes(app);
  registerResetRoutes(app);
}
