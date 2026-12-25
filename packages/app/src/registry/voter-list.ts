import type { ElectionFinder } from '../elections/election-finder';
import type { ElectionRulebook } from '../elections/ports';
import type { Election, User } from '../shared/entities';
import { InvalidInputError, NotFoundError } from '../shared/errors';
import type { Page, PageRequest } from '../shared/pagination';
import type { AuditTrail, Clock, IdGenerator } from '../shared/ports';
import type { VoterListMember } from './entities';
import type { MemberRepository, VoterListRepository } from './ports';

/** Who may vote in an election: members of the workspace registry, listed until the list locks. */
export class VoterList {
  static readonly MAX_MEMBERS_PER_REQUEST = 100;
  static readonly REGISTRY_BATCH = 500;

  constructor(
    private readonly finder: ElectionFinder,
    private readonly voters: VoterListRepository,
    private readonly members: MemberRepository,
    private readonly rulebook: ElectionRulebook,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async list(user: User, electionId: string, page: PageRequest, search?: string): Promise<Page<VoterListMember>> {
    const election = await this.finder.find(user, electionId, 'view_voter_list');

    return this.voters.list(election.id, page, search?.trim() || undefined);
  }

  async add(user: User, electionId: string, memberIds: string[]): Promise<number> {
    const election = await this.editable(user, electionId);
    const unique = [...new Set(memberIds)];
    if (unique.length === 0 || unique.length > VoterList.MAX_MEMBERS_PER_REQUEST) {
      throw new InvalidInputError(`Add between 1 and ${VoterList.MAX_MEMBERS_PER_REQUEST} members at a time.`);
    }

    const added = await this.listMembers(election, unique);
    await this.record(user, election, 'voter_list.added', { members: added });

    return added;
  }

  /** Lists one batch of registry members, in id order after `cursor`. Repeat with the returned cursor until null. */
  async addFromRegistry(
    user: User,
    electionId: string,
    cursor?: string,
  ): Promise<{ added: number; nextCursor: string | null }> {
    const election = await this.editable(user, electionId);
    const page = await this.members.list(election.workspaceId, { limit: VoterList.REGISTRY_BATCH, cursor });
    const added = page.items.length
      ? await this.listMembers(
          election,
          page.items.map((member) => member.id),
        )
      : 0;

    await this.record(user, election, 'voter_list.added_from_registry', { members: added });

    return { added, nextCursor: page.nextCursor };
  }

  async remove(user: User, electionId: string, entryId: string): Promise<void> {
    const election = await this.editable(user, electionId);
    const entry = await this.voters.findById(entryId);
    if (!entry || entry.electionId !== election.id) {
      throw new NotFoundError('Voter not found on this list.');
    }

    await this.voters.remove(entry.id);
    await this.record(user, election, 'voter_list.removed', { member_id: entry.memberId });
  }

  private async editable(user: User, electionId: string): Promise<Election> {
    const election = await this.finder.find(user, electionId, 'edit_voter_list');
    if (!this.rulebook.rules(election.status).voter_list_editable) {
      throw new InvalidInputError("Voters have started checking in, so this list can't be changed.");
    }

    return election;
  }

  private listMembers(election: Election, memberIds: string[]): Promise<number> {
    return this.voters.addMembers(
      election.id,
      election.workspaceId,
      memberIds.map((memberId) => ({ id: this.ids.next(), memberId })),
      this.clock.now().toISOString(),
    );
  }

  private record(user: User, election: Election, action: string, payload: Record<string, unknown>) {
    return this.audit.record({
      actorId: user.id,
      workspaceId: election.workspaceId,
      action,
      targetType: 'election',
      targetId: election.id,
      payload,
    });
  }
}
