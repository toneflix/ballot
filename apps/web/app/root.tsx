import './app.css';

import type { ReactNode } from 'react';
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration, useLocation } from 'react-router';
import type { Route } from './+types/root';
import { AuthCard } from './components/ui/auth-card';
import { NavigationProgress } from './components/ui/navigation-progress';
import { OpeningScreen } from './components/ui/opening-screen';

export const links: Route.LinksFunction = () => [
  { rel: 'icon', href: '/favicon.ico', sizes: '32x32' },
  { rel: 'icon', href: '/logo.svg', type: 'image/svg+xml' },
  { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
];

export const meta: Route.MetaFunction = () => [
  { title: 'Toneflix Ballot' },
  {
    name: 'description',
    content: 'Online voting your whole group can trust.',
  },
];

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body className="min-h-dvh font-sans">
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return (
    <>
      <NavigationProgress />
      <Outlet />
    </>
  );
}

export const HydrateFallback = OpeningScreen;

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const { pathname } = useLocation();
  const managing = /^\/(w|workspaces)(\/|$)/.test(pathname);
  const missing = managing
    ? 'It may have moved, or you may not have access to it.'
    : 'Check that you have the full link your organizers sent you.';

  return (
    <AuthCard title={notFound ? 'Page not found' : 'Something went wrong'}>
      <p className="mt-2 text-sm text-muted">{notFound ? missing : 'Try again in a moment.'}</p>
      <a
        href={managing ? '/workspaces' : '/'}
        className="mt-6 inline-block text-sm font-medium text-accent-strong hover:underline"
      >
        {managing ? 'Go to your workspaces' : 'Go to the home page'}
      </a>
    </AuthCard>
  );
}
