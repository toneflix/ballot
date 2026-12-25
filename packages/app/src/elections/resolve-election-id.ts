import { NotFoundError } from '../shared/errors';
import type { ElectionRepository } from '../shared/ports';
import { ElectionSlug } from './election-slug';

/** Turns the election part of a public link, an id or a slug, into the election's id. */
export class ResolveElectionId {
  constructor(private readonly elections: ElectionRepository) {}

  async execute(idOrSlug: string): Promise<string> {
    const value = idOrSlug.toLowerCase();
    if (ElectionSlug.ID.test(value)) {
      return value;
    }

    const id = await this.elections.findIdBySlug(value);
    if (!id) {
      throw new NotFoundError('Election not found.');
    }

    return id;
  }
}
