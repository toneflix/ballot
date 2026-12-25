import { type MouseEvent, useEffect, useState } from 'react';
import { matchPath, useLocation, useNavigation } from 'react-router';

/** Waits shorter than this show no indicator, so fast pages do not flicker. */
export const INDICATOR_DELAY_MS = 120;

/** Layouts that stay on screen while one of their tabs replaces another. */
const TABBED_LAYOUTS = [
  { base: '/w/:workspace/elections/:election', tabs: ['', '/voters', '/roles', '/mock', '/new-mock', '/settings'] },
  { base: '/system', tabs: ['', '/roles'] },
  { base: '/results/:election', tabs: ['', '/ballots', '/commitments'] },
];

/** The base path of the tabbed layout a page belongs to, or null. */
function tabbedBase(pathname: string): string | null {
  for (const { base, tabs } of TABBED_LAYOUTS) {
    const match = tabs.map((tab) => matchPath(base + tab, pathname)).find((found) => found !== null);
    if (match) {
      return match.pathname.split('/').slice(0, base.split('/').length).join('/');
    }
  }

  return null;
}

/** True once `active` has held for `delay` milliseconds. */
export function useDelayed(active: boolean, delay = INDICATOR_DELAY_MS): boolean {
  const [elapsed, setElapsed] = useState(false);

  useEffect(() => {
    if (!active) {
      return;
    }

    const timer = setTimeout(() => setElapsed(true), delay);

    return () => {
      clearTimeout(timer);
      setElapsed(false);
    };
  }, [active, delay]);

  return active && elapsed;
}

/** The page a followed link is loading, and whether only a tab inside the current layout changes. */
export function usePendingPage(): { pathname: string; scope: 'page' | 'tab' } | null {
  const { location, formData } = useNavigation();
  const current = useLocation();
  if (!location || formData || location.pathname === current.pathname) {
    return null;
  }

  const base = tabbedBase(location.pathname);

  return {
    pathname: location.pathname,
    scope: base !== null && base === tabbedBase(current.pathname) ? 'tab' : 'page',
  };
}

/** Tells a submit button whether the form submission in progress is the one it started. */
export function useSubmitPending() {
  const submitting = useNavigation().formData !== undefined;
  const [pressed, setPressed] = useState(false);

  useEffect(() => {
    if (!submitting) {
      setPressed(false);
    }
  }, [submitting]);

  return {
    pending: pressed && submitting,
    press: (event: MouseEvent<HTMLButtonElement>) =>
      setPressed(event.currentTarget.type === 'submit' && event.currentTarget.form?.matches(':valid') === true),
  };
}
