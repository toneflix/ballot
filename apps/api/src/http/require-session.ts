import { UnauthenticatedError } from '@ballot/app';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../env';
import { SessionCookie } from './session-cookie';

/** Resolves the session from the bearer header or the session cookie and puts the user on the context. */
export const requireSession = createMiddleware<AppEnv>(async (c, next) => {
  const [scheme, bearer] = (c.req.header('Authorization') ?? '').split(' ');
  const token = scheme === 'Bearer' && bearer ? bearer : SessionCookie.read(c);
  if (!token) {
    throw new UnauthenticatedError();
  }

  c.set('auth', await c.var.services.authenticate.execute(token));

  await next();
});
