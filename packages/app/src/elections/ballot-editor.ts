import type { Election, User } from '../shared/entities';
import { InvalidInputError } from '../shared/errors';
import type { ElectionFinder } from './election-finder';
import type { ElectionRulebook } from './ports';

/** Loads an election for a ballot change: the user needs edit_ballot and the ballot must not be frozen. */
export class BallotEditor {
  constructor(
    private readonly finder: ElectionFinder,
    private readonly rulebook: ElectionRulebook,
  ) {}

  async open(user: User, electionId: string): Promise<Election> {
    const election = await this.finder.find(user, electionId, 'edit_ballot');
    this.ensureEditable(election);

    return election;
  }

  ensureEditable(election: Election): void {
    if (!this.rulebook.rules(election.status).ballot_editable) {
      throw new InvalidInputError('Offices and candidates are frozen once voting opens.');
    }
  }
}
