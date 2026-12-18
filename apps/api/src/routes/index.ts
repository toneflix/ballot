import type { OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { registerAuthRoutes } from './auth';
import { registerElectionRoutes } from './elections';
import { registerElectionVoterRoutes } from './elections-voters';
import { registerHealthRoutes } from './health';
import { registerMeRoutes } from './me';
import { registerRegistryRoutes } from './registry';
import { registerRegistryImportRoutes } from './registry-imports';
import { registerWorkspaceRoutes } from './workspaces';
import { registerWorkspaceRoleRoutes } from './workspaces-roles';

/** Every route module. Each feature track adds its own module and one line here. */
export function registerRoutes(app: OpenAPIHono<AppEnv>) {
  registerHealthRoutes(app);
  registerAuthRoutes(app);
  registerMeRoutes(app);
  registerWorkspaceRoutes(app);
  registerWorkspaceRoleRoutes(app);
  registerElectionRoutes(app);
  registerElectionVoterRoutes(app);
  registerRegistryRoutes(app);
  registerRegistryImportRoutes(app);
}
