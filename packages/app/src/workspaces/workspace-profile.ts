import { InvalidInputError } from '../shared/errors';

export interface WorkspaceProfileInput {
  name: string;
  country: string;
  phoneRegion: string;
}

/** Checks and tidies the fields an organizer types for a workspace. */
export class WorkspaceProfile {
  static readonly SLUG = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;
  static readonly MAX_NAME_LENGTH = 120;

  static slug(raw: string): string {
    const slug = raw.trim().toLowerCase();
    if (!WorkspaceProfile.SLUG.test(slug)) {
      throw new InvalidInputError('Use 3 to 48 lowercase letters, digits or hyphens for the address.');
    }

    return slug;
  }

  static clean(input: WorkspaceProfileInput, phoneRegions: string[]): WorkspaceProfileInput {
    const name = input.name.trim().replace(/\s+/g, ' ');
    if (!name || name.length > WorkspaceProfile.MAX_NAME_LENGTH) {
      throw new InvalidInputError(`Give the workspace a name of up to ${WorkspaceProfile.MAX_NAME_LENGTH} characters.`);
    }

    const country = input.country.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(country)) {
      throw new InvalidInputError('Use a two-letter country code, such as NG.');
    }

    const phoneRegion = input.phoneRegion.trim().toUpperCase();
    if (!phoneRegions.includes(phoneRegion)) {
      throw new InvalidInputError('Choose a supported phone region.');
    }

    return { name, country, phoneRegion };
  }
}
