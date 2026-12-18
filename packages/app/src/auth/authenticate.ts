import type { Session, User } from '../shared/entities';
import { UnauthenticatedError } from '../shared/errors';
import type { Clock, SessionRepository, UserRepository } from '../shared/ports';
import { SecretToken } from '../shared/secret-token';

export interface Authenticated {
  user: User;
  session: Session;
}

/** Resolves a session token to its user, or fails when the session is unknown or expired. */
export class Authenticate {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly users: UserRepository,
    private readonly clock: Clock,
  ) {}

  async execute(sessionToken: string): Promise<Authenticated> {
    const session = await this.sessions.findByTokenHash(await SecretToken.digest(sessionToken));
    if (!session || new Date(session.expiresAt) <= this.clock.now()) {
      throw new UnauthenticatedError();
    }

    const user = await this.users.findById(session.userId);
    if (!user) {
      throw new UnauthenticatedError();
    }

    return { user, session };
  }
}
