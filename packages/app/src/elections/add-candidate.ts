import type { User } from '../shared/entities';
import { InvalidInputError } from '../shared/errors';
import type { AuditTrail, Clock, IdGenerator } from '../shared/ports';
import { BallotLimits } from './ballot-limits';
import type { CandidacyRules } from './candidacy-rules';
import type { ElectionFinder } from './election-finder';
import type { Candidate } from './entities';
import type { CandidateRepository } from './ports';

export interface AddCandidateInput {
  electionId: string;
  officeId: string;
  /** The registry member standing, when the candidate is one. Their name is used when `name` is empty. */
  memberId?: string | null | undefined;
  name?: string | null | undefined;
  photoKey?: string | null | undefined;
  statement?: string | null | undefined;
}

/** Puts a candidate on the ballot under one office. */
export class AddCandidate {
  constructor(
    private readonly finder: ElectionFinder,
    private readonly rules: CandidacyRules,
    private readonly candidates: CandidateRepository,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(actor: User, input: AddCandidateInput): Promise<Candidate> {
    const election = await this.finder.find(actor, input.electionId, 'edit_ballot');
    const { office, member } = await this.rules.ensureCanStand(election, input.officeId, input.memberId ?? null);

    const name = (input.name?.trim().replace(/\s+/g, ' ') || member?.fullName) ?? '';
    if (!name || name.length > BallotLimits.MAX_TITLE_LENGTH) {
      throw new InvalidInputError(`Give the candidate a name of up to ${BallotLimits.MAX_TITLE_LENGTH} characters.`);
    }

    const candidate: Candidate = {
      id: this.ids.next(),
      electionId: election.id,
      officeId: office.id,
      memberId: member?.id ?? null,
      name,
      photoKey: input.photoKey ?? null,
      statement: CandidateStatement.clean(input.statement),
      position: await this.candidates.countForOffice(office.id),
      createdAt: this.clock.now().toISOString(),
    };

    await this.candidates.create(candidate);
    await this.audit.record({
      actorId: actor.id,
      workspaceId: election.workspaceId,
      action: 'candidate.added',
      targetType: 'candidate',
      targetId: candidate.id,
      payload: { election_id: election.id, office_id: office.id, member_id: candidate.memberId, name },
    });

    return candidate;
  }
}

export const CandidateStatement = {
  clean(statement: string | null | undefined): string | null {
    const trimmed = statement?.trim() ?? '';
    if (trimmed.length > BallotLimits.MAX_STATEMENT_LENGTH) {
      throw new InvalidInputError(`Keep the statement under ${BallotLimits.MAX_STATEMENT_LENGTH} characters.`);
    }

    return trimmed || null;
  },
};
