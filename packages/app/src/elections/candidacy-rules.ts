import type { Member } from '../registry/entities';
import type { MemberRepository } from '../registry/ports';
import type { Election } from '../shared/entities';
import { ConflictError, InvalidInputError } from '../shared/errors';
import type { RoleAssignmentRepository } from '../shared/ports';
import { BallotLimits } from './ballot-limits';
import type { Office } from './entities';
import type { CandidateRepository, ElectionRulebook, OfficeRepository } from './ports';

/**
 * Who may stand for an office: the ballot must still be editable, the office must have room,
 * and a member may stand once per office and never while holding a role in the same election.
 */
export class CandidacyRules {
  constructor(
    private readonly offices: OfficeRepository,
    private readonly candidates: CandidateRepository,
    private readonly members: MemberRepository,
    private readonly assignments: RoleAssignmentRepository,
    private readonly rulebook: ElectionRulebook,
  ) {}

  async ensureCanStand(
    election: Election,
    officeId: string,
    memberId: string | null,
  ): Promise<{ office: Office; member: Member | null }> {
    if (!this.rulebook.rules(election.status).ballot_editable) {
      throw new InvalidInputError('Offices and candidates are frozen once voting opens.');
    }

    const office = await this.offices.findById(officeId);
    if (!office || office.electionId !== election.id) {
      throw new InvalidInputError('That office is not on this ballot.');
    }
    if ((await this.candidates.countForOffice(office.id)) >= BallotLimits.MAX_CANDIDATES_PER_OFFICE) {
      throw new InvalidInputError(`An office can have up to ${BallotLimits.MAX_CANDIDATES_PER_OFFICE} candidates.`);
    }
    if (!memberId) {
      return { office, member: null };
    }

    const member = await this.members.findById(memberId);
    if (!member || member.workspaceId !== election.workspaceId) {
      throw new InvalidInputError('That member is not in this workspace’s registry.');
    }
    if (await this.candidates.standsFor(office.id, member.id)) {
      throw new ConflictError(`${member.fullName} already stands for ${office.title}.`);
    }
    if (member.email && (await this.assignments.electionRoleHeldByEmail(election.id, member.email))) {
      throw new InvalidInputError(`${member.fullName} holds a role in this election, so cannot stand in it.`);
    }

    return { office, member };
  }
}
