import { UnauthenticatedError } from '../shared/errors';
import type { Clock, IdGenerator } from '../shared/ports';
import { SecretToken } from '../shared/secret-token';
import type { PassPurpose, VoterPass } from './entities';
import type { VoterPassRepository } from './ports';

export interface IssuedPass {
  token: string;
  expiresAt: string;
  purpose: PassPurpose;
}

/** Issues and checks voter passes. The token goes to the voter; only its digest is stored. */
export class VoterPasses {
  static readonly TTL_MINUTES = 120;

  constructor(
    private readonly passes: VoterPassRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async issue(electionId: string, entryId: string, purpose: PassPurpose): Promise<IssuedPass> {
    const now = this.clock.now();
    const token = SecretToken.generate();
    const expiresAt = new Date(now.getTime() + VoterPasses.TTL_MINUTES * 60 * 1000).toISOString();

    await this.passes.create({
      id: this.ids.next(),
      electionId,
      entryId,
      purpose,
      tokenHash: await SecretToken.digest(token),
      expiresAt,
      createdAt: now.toISOString(),
    });

    return { token, expiresAt, purpose };
  }

  /** Finds a live pass for the election and purpose, or fails as unauthenticated. */
  async resolve(token: string | undefined, electionId: string, purpose: PassPurpose): Promise<VoterPass> {
    const expired = new UnauthenticatedError('Confirm who you are to continue.');
    if (!token) {
      throw expired;
    }

    const pass = await this.passes.findByTokenHash(await SecretToken.digest(token));
    if (!pass || pass.electionId !== electionId || pass.purpose !== purpose) {
      throw expired;
    }
    if (new Date(pass.expiresAt) <= this.clock.now()) {
      throw expired;
    }

    return pass;
  }

  revoke(pass: VoterPass): Promise<void> {
    return this.passes.delete(pass.id);
  }
}
