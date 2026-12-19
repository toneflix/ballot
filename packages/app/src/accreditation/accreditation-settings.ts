import type { User } from '../shared/entities';
import { InvalidInputError } from '../shared/errors';
import type { AuditTrail, Clock } from '../shared/ports';
import type { ElectionAccess } from './election-access';
import type { AccreditationPolicy } from './entities';
import { defaultPolicy } from './policy-defaults';
import type { AccreditationPolicyRepository, AccreditationRules } from './ports';

export type PolicyInput = Omit<AccreditationPolicy, 'electionId' | 'updatedAt'>;

/** Reads and sets an election's verification order, fallback, identity question and window. */
export class AccreditationSettings {
  constructor(
    private readonly elections: ElectionAccess,
    private readonly policies: AccreditationPolicyRepository,
    private readonly rules: AccreditationRules,
    private readonly audit: AuditTrail,
    private readonly clock: Clock,
  ) {}

  async get(user: User, electionId: string): Promise<AccreditationPolicy> {
    const election = await this.elections.require(user, electionId, 'view_election');

    return (await this.policies.find(election.id)) ?? defaultPolicy(election.id);
  }

  async set(user: User, electionId: string, input: PolicyInput): Promise<AccreditationPolicy> {
    const election = await this.elections.require(user, electionId, 'set_accreditation_policy');

    const checked = this.rules.route(input, { email: true, phone: true });
    if ('error' in checked) {
      throw new InvalidInputError(POLICY_ERRORS[checked.error] ?? 'This verification order is not valid.');
    }
    if (input.startsAt && input.endsAt && input.startsAt >= input.endsAt) {
      throw new InvalidInputError('The accreditation window must end after it starts.');
    }

    const policy: AccreditationPolicy = {
      ...input,
      electionId: election.id,
      updatedAt: this.clock.now().toISOString(),
    };

    await this.policies.save(policy, user.id);
    await this.audit.record({
      actorId: user.id,
      workspaceId: election.workspaceId,
      action: 'accreditation.policy_set',
      targetType: 'election',
      targetId: election.id,
      payload: {
        methods: policy.methods,
        fallback: policy.fallback,
        identity_check: policy.identityCheck,
        starts_at: policy.startsAt,
        ends_at: policy.endsAt,
      },
    });

    return policy;
  }
}

const POLICY_ERRORS: Record<string, string> = {
  no_methods: 'Pick at least one verification method.',
  duplicate_method: 'Each verification method can be listed once.',
  id_review_not_last: 'With fallback on, umpire ID review must come last.',
};
