import type { AuditTrail, SessionRepository } from '../shared/ports';
import type { Authenticated } from './authenticate';

export class EndSession {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly audit: AuditTrail,
  ) {}

  async execute({ user, session }: Authenticated): Promise<void> {
    await this.sessions.delete(session.id);
    await this.audit.record({
      actorId: user.id,
      action: 'auth.session_ended',
      targetType: 'session',
      targetId: session.id,
      payload: {},
    });
  }
}
