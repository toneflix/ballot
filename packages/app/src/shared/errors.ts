/** Base class for failures a use case reports to its caller. The API maps `code` to an HTTP status. */
export abstract class AppError extends Error {
  abstract readonly code: 'unauthenticated' | 'forbidden' | 'not_found' | 'invalid' | 'conflict' | 'rate_limited';
}

export class UnauthenticatedError extends AppError {
  readonly code = 'unauthenticated';

  constructor(message = 'Sign in to continue.') {
    super(message);
  }
}

export class ForbiddenError extends AppError {
  readonly code = 'forbidden';

  constructor(message = 'You do not have access to this.') {
    super(message);
  }
}

export class NotFoundError extends AppError {
  readonly code = 'not_found';

  constructor(message = 'Not found.') {
    super(message);
  }
}

export class InvalidInputError extends AppError {
  readonly code = 'invalid';

  constructor(
    message?: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** The change clashes with existing data, such as a duplicate member, or stored state disagrees with itself. */
export class ConflictError extends AppError {
  readonly code = 'conflict';

  constructor(
    message?: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export class RateLimitedError extends AppError {
  readonly code = 'rate_limited';

  constructor(message = 'Too many attempts. Try again later.') {
    super(message);
  }
}
