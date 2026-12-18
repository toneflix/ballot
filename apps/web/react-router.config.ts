import type { Config } from '@react-router/dev/config';

/**
 * Rendering is a deployment choice, not a code one. The default build is a static SPA;
 * BALLOT_SSR=1 builds the same routes as a Worker that server-renders each request.
 */
export const ssr = process.env.BALLOT_SSR === '1';

export default {
  ssr,
} satisfies Config;
