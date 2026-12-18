import type { Election, User } from '../shared/entities';
import { InvalidInputError } from '../shared/errors';
import type { AuditTrail, ElectionRepository } from '../shared/ports';
import { ElectionDetails, type ElectionDetailsInput } from './election-details';
import type { ElectionFinder } from './election-finder';
import type { ElectionRulebook } from './ports';

export class UpdateElection {
  constructor(
    private readonly finder: ElectionFinder,
    private readonly elections: ElectionRepository,
    private readonly rulebook: ElectionRulebook,
    private readonly audit: AuditTrail,
  ) {}

  async execute(user: User, electionId: string, input: ElectionDetailsInput): Promise<Election> {
    const election = await this.finder.find(user, electionId, 'edit_ballot');
    if (!this.rulebook.rules(election.status).ballot_editable) {
      throw new InvalidInputError('The election can no longer be edited once voting opens.');
    }

    const updated = { ...election, ...ElectionDetails.clean(input) };

    await this.elections.updateDetails(updated);
    await this.audit.record({
      actorId: user.id,
      workspaceId: election.workspaceId,
      action: 'election.updated',
      targetType: 'election',
      targetId: election.id,
      payload: { title: updated.title, opens_at: updated.opensAt, closes_at: updated.closesAt },
    });

    return updated;
  }
}
