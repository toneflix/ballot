import { InvalidInputError } from '../shared/errors';

export interface ElectionDetailsInput {
  title: string;
  opensAt: string | null;
  closesAt: string | null;
}

/** Checks an election's title and voting window. */
export class ElectionDetails {
  static readonly MAX_TITLE_LENGTH = 120;

  static clean(input: ElectionDetailsInput): ElectionDetailsInput {
    const title = input.title.trim().replace(/\s+/g, ' ');
    if (!title || title.length > ElectionDetails.MAX_TITLE_LENGTH) {
      throw new InvalidInputError(`Give the election a title of up to ${ElectionDetails.MAX_TITLE_LENGTH} characters.`);
    }

    const opensAt = ElectionDetails.time(input.opensAt, 'opening');
    const closesAt = ElectionDetails.time(input.closesAt, 'closing');
    if (opensAt && closesAt && closesAt <= opensAt) {
      throw new InvalidInputError('Voting must close after it opens.');
    }

    return { title, opensAt, closesAt };
  }

  private static time(value: string | null, label: string): string | null {
    if (!value) {
      return null;
    }

    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new InvalidInputError(`The ${label} time is not a valid date.`);
    }

    return parsed.toISOString();
  }
}
