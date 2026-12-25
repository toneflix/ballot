import type { NominationWindow } from '../nominations/nomination-window';
import type { NominationSettingsRepository } from '../nominations/ports';
import type { Election, Workspace } from '../shared/entities';
import { InvalidInputError, RateLimitedError } from '../shared/errors';
import type { AuditTrail, Clock, IdGenerator, Notifier } from '../shared/ports';
import { SecretToken } from '../shared/secret-token';
import type { AccreditationCalendar } from './accreditation-calendar';
import { ContactInput, Mask } from './contact';
import type { ElectionAccess } from './election-access';
import type { AccreditationPolicy, CodeChannel, ListedVoter, OtpChallenge, PassPurpose } from './entities';
import { OneTimeCode } from './one-time-code';
import { defaultPolicy } from './policy-defaults';
import type {
  AccreditationPolicyRepository,
  AccreditationRules,
  HumanCheck,
  OtpChallengeRepository,
  VoterListReader,
} from './ports';

export interface CodeRequest {
  electionId: string;
  contact: string;
  memberRef?: string | undefined;
  purpose: PassPurpose;
  humanToken?: string | undefined;
  ip: string | null;
}

export interface SentCode {
  challengeId: string | null;
  channel: CodeChannel | null;
  sentTo: string | null;
  expiresAt: string | null;
  alternatives: Array<{ channel: CodeChannel; sentTo: string }>;
  /** True when the voter has no contact this election can send a code to and must ask an umpire. */
  needsIdReview: boolean;
}

interface Recipient {
  voter: ListedVoter | null;
  channel: CodeChannel;
  sentTo: string;
  contactHash: string;
}

/**
 * Sends a one-time code to a listed voter, on the channel the election's policy picks from the contacts
 * the registry holds. A contact that matches nobody gets a stored challenge with a code that never
 * works, rate-limited and verified the same way. Offering the voter's other contacts on file still shows
 * that a contact is listed; elections that need to hide that turn on the identity question.
 */
export class RequestCode {
  constructor(
    private readonly elections: ElectionAccess,
    private readonly voters: VoterListReader,
    private readonly policies: AccreditationPolicyRepository,
    private readonly nominationSettings: NominationSettingsRepository,
    private readonly challenges: OtpChallengeRepository,
    private readonly rules: AccreditationRules,
    private readonly calendar: AccreditationCalendar,
    private readonly nominationWindow: NominationWindow,
    private readonly humans: HumanCheck,
    private readonly notifier: Notifier,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(request: CodeRequest): Promise<SentCode> {
    if (!(await this.humans.verify(request.humanToken, request.ip))) {
      throw new InvalidInputError("Tick the box to show you're not a robot, then try again.");
    }

    const { election, workspace } = await this.elections.find(request.electionId);
    const policy = await this.policyFor(election);
    await this.ensureOpen(election, request.purpose, policy);

    const contact = ContactInput.parse(request.contact, workspace.phoneRegion);
    const contactHash = await SecretToken.digest(`contact:${election.id}:${contact.value}`);
    const matches = await this.voters.findByContact(election.id, contact.lookup, 2);
    const voter = matches.length === 1 ? (matches[0] ?? null) : null;
    const refMatches =
      policy.identityCheck === 'none' ||
      (voter?.externalRef != null && voter.externalRef.toLowerCase() === request.memberRef?.trim().toLowerCase());
    const decoyChannel: CodeChannel = contact.kind === 'email' ? 'email' : 'sms';

    if (!voter || !refMatches) {
      const decoy = { voter: null, channel: decoyChannel, sentTo: Mask.of(decoyChannel, contact.value), contactHash };

      return {
        ...(await this.send(election, workspace, decoy, request.purpose)),
        alternatives: [],
        needsIdReview: false,
      };
    }

    const route = this.rules.route(policy, { email: voter.email !== null, phone: voter.phone !== null });
    if ('error' in route || route.ok.kind === 'id_review') {
      return { challengeId: null, channel: null, sentTo: null, expiresAt: null, alternatives: [], needsIdReview: true };
    }

    const recipient = this.recipient(voter, route.ok.channel, contactHash);
    const sent = await this.send(election, workspace, recipient, request.purpose);

    return { ...sent, alternatives: this.alternatives(voter, route.ok.alternatives), needsIdReview: false };
  }

  /** Sends a fresh code for an earlier challenge, on its channel or one of the voter's other contacts. */
  async resend(challengeId: string, channel: CodeChannel | undefined): Promise<SentCode> {
    const previous = await this.challenges.findById(challengeId);
    if (!previous) {
      throw new InvalidInputError('This code request has expired. Start again.');
    }

    const { election, workspace } = await this.elections.find(previous.electionId);
    const policy = await this.policyFor(election);
    await this.ensureOpen(election, previous.purpose, policy);

    const target = channel ?? previous.channel;
    const voter = previous.entryId ? await this.voters.findByEntry(previous.entryId) : null;
    if (!voter) {
      if (target !== previous.channel) {
        throw new InvalidInputError(
          "We can't send a code there for this election. Check it, or try another email or phone number.",
        );
      }

      const decoy = { voter: null, channel: target, sentTo: previous.sentTo, contactHash: previous.contactHash };

      return {
        ...(await this.send(election, workspace, decoy, previous.purpose)),
        alternatives: [],
        needsIdReview: false,
      };
    }

    const route = this.rules.route(policy, { email: voter.email !== null, phone: voter.phone !== null });
    const allowed = 'ok' in route && route.ok.kind === 'code' ? [route.ok.channel, ...route.ok.alternatives] : [];
    if (!allowed.includes(target)) {
      throw new InvalidInputError(
        "We can't send a code there for this election. Check it, or try another email or phone number.",
      );
    }

    const sent = await this.send(
      election,
      workspace,
      this.recipient(voter, target, previous.contactHash),
      previous.purpose,
    );
    const others = allowed.filter((other) => other !== target);

    return { ...sent, alternatives: this.alternatives(voter, others), needsIdReview: false };
  }

  private async policyFor(election: Election): Promise<AccreditationPolicy> {
    return (await this.policies.find(election.id)) ?? defaultPolicy(election.id);
  }

  private async ensureOpen(election: Election, purpose: PassPurpose, policy: AccreditationPolicy): Promise<void> {
    const open =
      purpose === 'vote'
        ? this.calendar.accreditationOpen(election, policy)
        : this.nominationWindow.isOpen(election, await this.nominationSettings.find(election.id));

    if (!open) {
      throw new InvalidInputError(
        purpose === 'vote'
          ? 'Accreditation is not open for this election.'
          : 'Nominations are not open for this election.',
      );
    }
  }

  private recipient(voter: ListedVoter, channel: CodeChannel, contactHash: string): Recipient {
    return { voter, channel, sentTo: Mask.of(channel, contactFor(voter, channel)), contactHash };
  }

  private alternatives(voter: ListedVoter, channels: CodeChannel[]): SentCode['alternatives'] {
    return channels.map((channel) => ({ channel, sentTo: Mask.of(channel, contactFor(voter, channel)) }));
  }

  /** Stores a challenge and, for a listed voter, delivers the code. Decoys store a code nobody holds. */
  private async send(
    election: Election,
    workspace: Workspace,
    recipient: Recipient,
    purpose: PassPurpose,
  ): Promise<Omit<SentCode, 'alternatives' | 'needsIdReview'>> {
    const now = this.clock.now();
    const codeRules = this.rules.codeRules();
    const hourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
    const entryId = recipient.voter?.entryId ?? null;
    if (
      (await this.challenges.countSentSince(recipient.contactHash, entryId, hourAgo)) >= codeRules.max_sends_per_hour
    ) {
      throw new RateLimitedError('Too many codes sent. Try again in an hour, or ask an umpire to check your ID.');
    }

    const id = this.ids.next();
    const code = recipient.voter ? OneTimeCode.generate(codeRules.digits) : SecretToken.generate();
    const expiresAt = new Date(now.getTime() + codeRules.ttl_minutes * 60 * 1000).toISOString();
    const challenge: OtpChallenge = {
      id,
      electionId: election.id,
      entryId,
      contactHash: recipient.contactHash,
      purpose,
      channel: recipient.channel,
      sentTo: recipient.sentTo,
      codeHash: await OneTimeCode.digest(id, code),
      attempts: 0,
      expiresAt,
      verifiedAt: null,
      createdAt: now.toISOString(),
    };

    await this.challenges.create(challenge);
    if (recipient.voter) {
      await this.deliver(election, workspace, recipient.voter, recipient.channel, code, expiresAt, purpose);
    }

    return { challengeId: id, channel: recipient.channel, sentTo: recipient.sentTo, expiresAt };
  }

  private async deliver(
    election: Election,
    workspace: Workspace,
    voter: ListedVoter,
    channel: CodeChannel,
    code: string,
    expiresAt: string,
    purpose: PassPurpose,
  ): Promise<void> {
    await this.notifier.sendAccessCode({
      channel,
      to: contactFor(voter, channel),
      name: voter.fullName,
      code,
      electionTitle: election.title,
      workspaceName: workspace.name,
      expiresAt,
    });
    await this.audit.record({
      actorId: null,
      workspaceId: election.workspaceId,
      action: 'accreditation.code_sent',
      targetType: 'voter_list_entry',
      targetId: voter.entryId,
      payload: { election_id: election.id, channel, purpose },
    });
  }
}

function contactFor(voter: ListedVoter, channel: CodeChannel): string {
  const contact = channel === 'email' ? voter.email : voter.phone;
  if (!contact) {
    throw new InvalidInputError(
      "We can't send a code there for this election. Check it, or try another email or phone number.",
    );
  }

  return contact;
}
