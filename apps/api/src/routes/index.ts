import type { OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { registerAuditRoutes } from './audit';
import { registerAuthRoutes } from './auth';
import { registerBrandingRoutes } from './branding';
import { registerHealthRoutes } from './health';
import { registerMeRoutes } from './me';
import { registerResultsRoutes } from './results';
import { registerWorkspaceRoutes } from './workspaces';

/** Every route module. Each feature track adds its own module and one line here. */
export function registerRoutes(app: OpenAPIHono<AppEnv>) {
  registerHealthRoutes(app);
  registerAuthRoutes(app);
  registerMeRoutes(app);
  registerWorkspaceRoutes(app);
  registerAuditRoutes(app);
  registerResultsRoutes(app);
  registerBrandingRoutes(app);
}
