import { z } from '@hono/zod-openapi';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../env';

export const PublicElectionParams = z.object({
  election: z.string().min(1).max(100).openapi({ description: 'Election id or slug.', example: '2026-exco-election' }),
});

/** Finds the election a public path names, by id or slug, and puts its id on the context. */
export const resolveElection = createMiddleware<AppEnv, '/public/elections/:election/*'>(async (c, next) => {
  c.set('electionId', await c.var.services.resolveElectionId.execute(c.req.param('election')));

  await next();
});
