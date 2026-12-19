import { ForbiddenError, InvalidInputError, UnauthenticatedError } from '../shared/errors';
import type { AuditTrail, Clock, ElectionRepository, IdGenerator } from '../shared/ports';
import type { AccreditationCalendar } from './accreditation-calendar';
import { OneTimeCode } from './one-time-code';
import { defaultPolicy } from './policy-defaults';
import type {
  AccreditationPolicyRepository,
  AccreditationRepository,
  AccreditationRules,
  OtpChallengeRepository,
  VoterListReader,
} from './ports';
import type { IssuedPass, VoterPasses } from './voter-passes';

export interface VerifiedVoter extends IssuedPass {
  electionId: string;
  voterName: string;
}

/**
 * Checks a one-time code. A correct code for voting accredits the voter; either purpose returns a voter pass.
 * Each challenge allows a fixed number of attempts and works once.
 */
export class VerifyCode {
  constructor(
    private readonly challenges: OtpChallengeRepository,
    private readonly accreditations: AccreditationRepository,
    private readonly voters: VoterListReader,
    private readonly elections: ElectionRepository,
    private readonly policies: AccreditationPolicyRepository,
    private readonly calendar: AccreditationCalendar,
    private readonly passes: VoterPasses,
    private readonly rules: AccreditationRules,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(challengeId: string, code: string): Promise<VerifiedVoter> {
    const expired = new UnauthenticatedError('This code has expired or was used up. Ask for a new one.');
    const now = this.clock.now();
    const { max_attempts: maxAttempts } = this.rules.codeRules();

    const challenge = await this.challenges.findById(challengeId);
    if (!challenge || challenge.verifiedAt !== null || new Date(challenge.expiresAt) <= now) {
      throw expired;
    }
    if (!(await this.challenges.recordAttempt(challenge.id, maxAttempts))) {
      throw expired;
    }

    if ((await OneTimeCode.digest(challenge.id, code)) !== challenge.codeHash) {
      const left = maxAttempts - challenge.attempts - 1;
      throw left > 0
        ? new InvalidInputError(`That code is not right. ${left} ${left === 1 ? 'attempt' : 'attempts'} left.`)
        : expired;
    }

    const voter = challenge.entryId ? await this.voters.findByEntry(challenge.entryId) : null;
    if (!voter || !(await this.challenges.markVerified(challenge.id, now.toISOString()))) {
      throw expired;
    }

    if (challenge.purpose === 'vote') {
      await this.ensureAccreditationOpen(challenge.electionId);
      await this.accredit(challenge.electionId, voter.entryId, challenge.channel, now.toISOString());
    }

    const pass = await this.passes.issue(challenge.electionId, voter.entryId, challenge.purpose);

    return { ...pass, electionId: challenge.electionId, voterName: voter.fullName };
  }

  private async ensureAccreditationOpen(electionId: string): Promise<void> {
    const election = await this.elections.findById(electionId);
    const policy = (await this.policies.find(electionId)) ?? defaultPolicy(electionId);

    if (!election || !this.calendar.accreditationOpen(election, policy)) {
      throw new ForbiddenError('Accreditation has closed for this election.');
    }
  }

  private async accredit(electionId: string, entryId: string, channel: 'email' | 'sms', at: string): Promise<void> {
    const election = await this.elections.findById(electionId);
    if (!election || (await this.accreditations.findByEntry(entryId))) {
      return;
    }

    const id = this.ids.next();
    await this.accreditations.record({
      id,
      electionId,
      entryId,
      method: channel === 'email' ? 'email_code' : 'sms_code',
      verifiedAt: at,
      reviewedBy: null,
    });
    await this.audit.record({
      actorId: null,
      workspaceId: election.workspaceId,
      action: 'accreditation.verified',
      targetType: 'voter_list_entry',
      targetId: entryId,
      payload: { election_id: electionId, method: channel === 'email' ? 'email_code' : 'sms_code' },
    });
  }
}
