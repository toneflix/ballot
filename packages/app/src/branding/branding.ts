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

export interface StoredLogo {
  body: ReadableStream;
  contentType: string;
}

export interface LogoStore {
  put(key: string, body: ArrayBuffer, contentType: string): Promise<void>;
  get(key: string): Promise<StoredLogo | null>;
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
