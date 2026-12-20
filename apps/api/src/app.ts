import { errorBody, handleError } from './http/errors';

import type { AppEnv } from './env';
import { Hono } from 'hono';
import { OpenAPIHono } from '@hono/zod-openapi';
import type { ServicesFactory } from './services';
import { cors } from 'hono/cors';
import { registerRoutes } from './routes';

export const OPENAPI_INFO = {
  openapi: '3.1.0',
  info: {
    title: 'Toneflix Ballot API',
    version: '0.1.0',
    description: 'Contract shared by every Toneflix Ballot backend. Generated from the Workers API.',
  },
};

export function createApp(services: ServicesFactory) {
  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        const message = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');

        return c.json(errorBody('invalid', message), 422);
      }
    },
  });

  app.openAPIRegistry.registerComponent('securitySchemes', 'session', {
    type: 'http',
    scheme: 'bearer',
    description: 'Session token from POST /auth/sessions.',
  });

  app.use(async (c, next) => {
    c.set('services', services(c.env));
    await next();
  });
  app.use((c, next) => cors({ origin: c.env.APP_URL, credentials: true, maxAge: 600 })(c, next));

  registerRoutes(app);

  app.doc31('/openapi.json', OPENAPI_INFO);
  app.notFound((c) => c.json(errorBody('not_found', 'Not found.'), 404));
  app.onError(handleError);

  return app;
}

/** Serves the API at the root and under /api, so it can sit behind the app's own domain at /api. */
export function createWorkerApp(services: ServicesFactory) {
  const app = createApp(services);

  return new Hono<AppEnv>().route('/api', app).route('/', app);
}
