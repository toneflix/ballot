import type { ElectionRepository } from '../shared/ports';

/** The readable name an election goes by in public links, made from its title. */
export class ElectionSlug {
  static readonly MAX_LENGTH = 60;
  static readonly ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  private static readonly FALLBACK = 'election';

  static from(title: string): string {
    const slug = title
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, ElectionSlug.MAX_LENGTH)
      .replace(/^-|-$/g, '');

    return !slug || ElectionSlug.ID.test(slug) ? ElectionSlug.FALLBACK : slug;
  }

  /** The title's slug, with the end of the election's id added when another election has it. */
  static async unique(elections: ElectionRepository, title: string, id: string): Promise<string> {
    const slug = ElectionSlug.from(title);

    return (await elections.findIdBySlug(slug)) ? `${slug}-${id.slice(-6)}` : slug;
  }
}
