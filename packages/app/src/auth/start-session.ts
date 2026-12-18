import type { User } from '../shared/entities';
import { UnauthenticatedError } from '../shared/errors';
import type {
  AppConfig,
  AuditTrail,
  Clock,
  IdGenerator,
  SessionRepository,
  SignInLinkRepository,
  UserRepository,
} from '../shared/ports';
import { SecretToken } from '../shared/secret-token';

export interface StartedSession {
  token: string;
  expiresAt: string;
  user: User;
}

/** Exchanges a sign-in link token for a session token. Each link works once, before it expires. */
export class StartSession {
  constructor(
    private readonly links: SignInLinkRepository,
    private readonly sessions: SessionRepository,
    private readonly users: UserRepository,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly config: AppConfig,
  ) {}

  async execute(linkToken: string): Promise<StartedSession> {
    const invalid = new UnauthenticatedError('This sign-in link is invalid or has expired.');
    const now = this.clock.now();

    const link = await this.links.findByTokenHash(await SecretToken.digest(linkToken));
    if (!link || link.usedAt !== null || new Date(link.expiresAt) <= now) {
      throw invalid;
    }

    const user = await this.users.findById(link.userId);
    if (!user || !(await this.links.claim(link.id, now.toISOString()))) {
      throw invalid;
    }

    const token = SecretToken.generate();
    const expiresAt = new Date(now.getTime() + this.config.sessionTtlHours * 60 * 60 * 1000).toISOString();
    const sessionId = this.ids.next();

    await this.sessions.create({
      id: sessionId,
      userId: user.id,
      tokenHash: await SecretToken.digest(token),
      expiresAt,
      createdAt: now.toISOString(),
    });
    await this.audit.record({
      actorId: user.id,
      action: 'auth.session_started',
      targetType: 'session',
      targetId: sessionId,
      payload: {},
    });

    return { token, expiresAt, user };
  }
}
