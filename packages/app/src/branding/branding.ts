import type { FileStore } from '../accreditation/ports';
import type { Palette } from './color-scheme';

export interface BrandingRecord {
  logoKey: string | null;
  colorScheme: string | null;
}

/** The logo and colour scheme stored on each workspace. */
export interface BrandingRepository {
  find(workspaceId: string): Promise<BrandingRecord | null>;
  setColorScheme(workspaceId: string, value: string): Promise<void>;
  setLogoKey(workspaceId: string, key: string | null): Promise<void>;
}

/** Uploaded files that can also be replaced, as logos are. */
export interface LogoStore extends FileStore {
  delete(key: string): Promise<void>;
}

/** How a workspace's pages look: its scheme, the colours it gives, and where its logo is served. */
export interface Branding {
  workspaceId: string;
  workspaceName: string;
  colorScheme: string;
  palette: Palette;
  /** API path of the logo, versioned so caches refresh on change. Null when there is none. */
  logoPath: string | null;
}
