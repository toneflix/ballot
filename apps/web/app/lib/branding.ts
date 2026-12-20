import { API_BASE } from './api';
import type { CSSProperties } from 'react';
import type { Schemas } from '@ballot/api-client';

/**
 * CSS variables that recolour a subtree with a workspace's palette. Tailwind's accent utilities read
 * these, so anything inside follows the workspace's scheme while the app chrome keeps Toneflix Ballot's own.
 */
export function brandStyle(palette: Schemas['Palette']): CSSProperties {
  return {
    '--color-accent': palette.accent,
    '--color-accent-strong': palette.strong,
    '--color-accent-tint': palette.tint,
    '--color-brand-dark': palette.dark,
  } as CSSProperties;
}

export const logoUrl = (path: string | null) => (path ? `${API_BASE}${path}` : null);
