import { NotFoundError } from '../shared/errors';
import type { ResultsElection, ResultsElections } from './results-election';

/** Statuses whose election page is public. Drafts stay private until they move on. */
const PUBLIC_STATUSES = new Set(['nomination', 'accreditation', 'open', 'closed', 'published']);

/** Loads an election for the public pages; anything private reads as not found. */
export class PublicElection {
  constructor(private readonly loader: ResultsElections) {}

  async load(electionId: string): Promise<ResultsElection> {
    const found = await this.loader.find(electionId);
    if (!found || !PUBLIC_STATUSES.has(found.election.status)) {
      throw new NotFoundError('Election not found.');
    }

    return found;
  }

  /** Tallies are public once voting ends, or while it runs when the election shows live results. */
  static talliesVisible(found: ResultsElection): boolean {
    const { status } = found.election;

    return status === 'closed' || status === 'published' || (status === 'open' && found.resultsVisibility === 'live');
  }

  /** The ballot log and receipt set are public once the final commitment exists. */
  static logPublished(found: ResultsElection): boolean {
    return found.finalSequence !== null;
  }
}
