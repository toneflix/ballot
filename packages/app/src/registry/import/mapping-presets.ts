import type { ImportMapping } from './entities';

export interface MappingPreset {
  headers: string[];
  mapping: ImportMapping;
}

/** The last column mapping a workspace used, offered again for the next file. */
export interface MappingPresets {
  find(workspaceId: string): Promise<MappingPreset | null>;
  save(workspaceId: string, preset: MappingPreset, now: string): Promise<void>;
}
