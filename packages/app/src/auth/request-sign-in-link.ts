import type {
  AppConfig,
  AuditTrail,
  Clock,
  IdGenerator,
  Notifier,
  SignInLinkRepository,
  UserRepository,
} from '../shared/ports';
import { SecretToken } from '../shared/secret-token';

/**
 * Emails a one-time sign-in link to an admin. Unknown and rate-limited addresses get the same
 * silent result, so the endpoint cannot be used to discover who has an account.
 */
export class RequestSignInLink {
  constructor(
    private readonly users: UserRepository,
    private readonly links: SignInLinkRepository,
    private readonly notifier: Notifier,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly config: AppConfig,
  ) {}

  async execute(email: string): Promise<void> {
    const user = await this.users.findByEmail(email.trim().toLowerCase());
    if (!user) {
      return;
    }

    const now = this.clock.now();
    const hourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
    if ((await this.links.countCreatedSince(user.id, hourAgo)) >= this.config.signInLinksPerHour) {
      return;
    }

    const token = SecretToken.generate();
    const expiresAt = new Date(now.getTime() + this.config.signInLinkTtlMinutes * 60 * 1000).toISOString();

    await this.links.create({
      id: this.ids.next(),
      userId: user.id,
      tokenHash: await SecretToken.digest(token),
      expiresAt,
      usedAt: null,
      createdAt: now.toISOString(),
    });

    const url = new URL('/auth/verify', this.config.appUrl);
    url.searchParams.set('token', token);

    await this.notifier.sendSignInLink({ to: user.email, name: user.name, url: url.toString(), expiresAt });
    await this.audit.record({
      actorId: null,
      action: 'auth.link_requested',
      targetType: 'user',
      targetId: user.id,
      payload: {},
    });
  }
}
