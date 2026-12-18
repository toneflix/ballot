import { index, layout, prefix, type RouteConfig, route } from '@react-router/dev/routes';

/** Each workspace section is its own route module, so feature tracks can work on them independently. */
export default [
  index('routes/home.tsx'),
  route('sign-in', 'routes/sign-in.tsx'),
  route('auth/verify', 'routes/verify.tsx'),
  route('sign-out', 'routes/sign-out.tsx'),
  ...prefix('w/:workspace', [
    layout('routes/workspace/layout.tsx', [
      index('routes/workspace/overview.tsx'),
      route('elections', 'routes/workspace/elections.tsx'),
      route('registry', 'routes/workspace/registry.tsx'),
      route('roles', 'routes/workspace/roles.tsx'),
      route('audit', 'routes/workspace/audit.tsx'),
      route('settings', 'routes/workspace/settings.tsx'),
    ]),
  ]),
] satisfies RouteConfig;
