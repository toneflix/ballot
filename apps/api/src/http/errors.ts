import { AppError } from '@ballot/app';
import type { ErrorHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { AppEnv } from '../env';

const STATUS: Record<AppError['code'], ContentfulStatusCode> = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  invalid: 422,
  conflict: 409,
  rate_limited: 429,
};

export const errorBody = (code: string, message: string, details?: Record<string, unknown>) => ({
  error: details ? { code, message, details } : { code, message },
});

/** Maps use case errors to their HTTP status. Anything else is logged and hidden behind a 500. */
export const handleError: ErrorHandler<AppEnv> = (error, c) => {
  if (error instanceof AppError) {
    const details = 'details' in error ? (error.details as Record<string, unknown> | undefined) : undefined;

    return c.json(errorBody(error.code, error.message, details), STATUS[error.code]);
  }
  if (error instanceof HTTPException && error.status < 500) {
    const code = Object.entries(STATUS).find(([, status]) => status === error.status)?.[0] ?? 'invalid';

    return c.json(errorBody(code, error.message), error.status);
  }

  console.error(error);

  return c.json(errorBody('internal', 'Something went wrong.'), 500);
};
