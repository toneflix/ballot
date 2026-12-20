import "./app.css";

import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  isRouteErrorResponse,
} from "react-router";

import { AuthCard } from "./components/ui/auth-card";
import { Logo } from "./components/ui/logo";
import type { ReactNode } from "react";
import type { Route } from "./+types/root";

export const meta: Route.MetaFunction = () => [
  { title: "Toneflix Ballot" },
  {
    name: "description",
    content:
      "Secure elections with accreditation, anonymous ballots and verifiable results.",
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
  return <Outlet />;
}

export function HydrateFallback() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="animate-pulse">
        <Logo tone="dark" />
      </div>
    </div>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const notFound = isRouteErrorResponse(error) && error.status === 404;

  return (
    <AuthCard title={notFound ? "Page not found" : "Something went wrong"}>
      <p className="mt-2 text-sm text-muted">
        {notFound
          ? "It may have moved, or you may not have access to it."
          : "Try again in a moment."}
      </p>
      <a
        href="/"
        className="mt-6 inline-block text-sm font-medium text-accent-strong hover:underline"
      >
        Go to your workspaces
      </a>
    </AuthCard>
  );
}
