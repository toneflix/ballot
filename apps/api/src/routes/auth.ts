import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { Present } from '../http/presenters';
import { requireSession } from '../http/require-session';
import { errorResponses, json, UserSchema } from '../http/schemas';
import { SessionCookie } from '../http/session-cookie';

const requestLink = createRoute({
  method: 'post',
  path: '/auth/sign-in-links',
  tags: ['Auth'],
  summary: 'Email a one-time sign-in link',
  description: 'Always answers 202, whether or not the address has an account.',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({ email: z.email().max(320) }).openapi('SignInLinkRequest'),
        },
      },
    },
  },
  responses: {
    202: json(z.object({ status: z.literal('sent') }).openapi('SignInLinkSent'), 'Link sent if the account exists.'),
    422: errorResponses[422],
  },
});

const startSession = createRoute({
  method: 'post',
  path: '/auth/sessions',
  tags: ['Auth'],
  summary: 'Exchange a sign-in link token for a session',
  description: 'Sets the HttpOnly session cookie. Non-browser clients send the cookie value as a bearer token.',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({ token: z.string().min(1).max(200) }).openapi('SessionRequest'),
        },
      },
    },
  },
  responses: {
    201: json(z.object({ expires_at: z.string(), user: UserSchema }).openapi('SessionStarted'), 'Session started.'),
    401: errorResponses[401],
    422: errorResponses[422],
  },
});

const endSession = createRoute({
  method: 'delete',
  path: '/auth/sessions/current',
  tags: ['Auth'],
  summary: 'Sign out',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  responses: {
    204: { description: 'Signed out.' },
    401: errorResponses[401],
  },
});

export function registerAuthRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(requestLink, async (c) => {
    await c.var.services.requestSignInLink.execute(c.req.valid('json').email);

    return c.json({ status: 'sent' as const }, 202);
  });

  app.openapi(startSession, async (c) => {
    const session = await c.var.services.startSession.execute(c.req.valid('json').token);
    SessionCookie.write(c, session.token, session.expiresAt);

    return c.json({ expires_at: session.expiresAt, user: Present.user(session.user) }, 201);
  });

  app.openapi(endSession, async (c) => {
    await c.var.services.endSession.execute(c.var.auth);
    SessionCookie.clear(c);

    return c.body(null, 204);
  });
}
