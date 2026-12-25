import { index, layout, prefix, type RouteConfig, route } from '@react-router/dev/routes';

/** In SSR builds the public results pages use modules that also load their data on the server. */
const publicPage = (file: string) => (process.env.BALLOT_SSR === '1' ? file.replace(/\.tsx$/, '.ssr.tsx') : file);

/** Each workspace section is its own route module, so feature tracks can work on them independently. */
export default [
  index('routes/landing.tsx'),
  route('sign-in', 'routes/sign-in.tsx'),
  route('auth/verify', 'routes/verify.tsx'),
  route('sign-out', 'routes/sign-out.tsx'),
  route('workspaces', 'routes/workspaces.tsx'),
  route('workspaces/new', 'routes/workspaces-new.tsx'),
  route('system', 'routes/system/layout.tsx', [
    index('routes/system/people.tsx'),
    route('roles', 'routes/system/roles.tsx'),
  ]),
  route('system/reset', 'routes/system-reset.tsx'),
  ...prefix('results/:election', [
    layout(publicPage('routes/results/layout.tsx'), [
      index('routes/results/live.tsx'),
      route('ballots', publicPage('routes/results/ballots.tsx')),
      route('commitments', publicPage('routes/results/commitments.tsx')),
    ]),
  ]),
  ...prefix('w/:workspace', [
    layout('routes/workspace/layout.tsx', [
      index('routes/workspace/overview.tsx'),
      route('elections', 'routes/workspace/elections.tsx'),
      route('elections/:election', 'routes/workspace/elections/layout.tsx', [
        index('routes/workspace/elections/ballot.tsx'),
        route('voters', 'routes/workspace/elections/voters.tsx'),
        route('roles', 'routes/workspace/elections/roles.tsx'),
        route('mock', 'routes/workspace/elections/mock.tsx'),
        route('new-mock', 'routes/workspace/elections/new-mock.tsx'),
        route('settings', 'routes/workspace/elections/settings.tsx'),
      ]),
      route('elections/:election/results', 'routes/workspace/election-results.tsx'),
      route('registry', 'routes/workspace/registry.tsx'),
      route('registry/imports/:import', 'routes/workspace/registry/import.tsx'),
      route('roles', 'routes/workspace/roles.tsx'),
      route('roles/custom', 'routes/workspace/roles/custom.tsx'),
      route('audit', 'routes/workspace/audit.tsx'),
      route('settings', 'routes/workspace/settings.tsx'),
      route('settings/branding', 'routes/workspace/branding.tsx'),
      route('elections/:election/umpire', 'routes/workspace/umpire.tsx'),
      route('elections/:election/nominations', 'routes/workspace/nominations.tsx'),
    ]),
  ]),
  ...prefix('vote/:election', [
    index('routes/vote/accredit.tsx'),
    route('code/:challenge', 'routes/vote/code.tsx'),
    route('id-review', 'routes/vote/id-review.tsx'),
    route('ballot', 'routes/vote/ballot.tsx'),
    route('receipt', 'routes/vote/receipt.tsx'),
    route('nominate', 'routes/vote/nominate.tsx'),
    route('nominations/respond', 'routes/vote/respond.tsx'),
    route('nominations/:nomination', 'routes/vote/second.tsx'),
  ]),
] satisfies RouteConfig;
