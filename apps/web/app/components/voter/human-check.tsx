import { useEffect, useRef, useState } from 'react';

interface TurnstileApi {
  render(element: HTMLElement, options: Record<string, unknown>): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SITE_KEY: string | undefined = import.meta.env.VITE_TURNSTILE_SITE_KEY || undefined;
const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/** Loads the Turnstile script once for the whole app. */
class TurnstileLoader {
  private static script: Promise<TurnstileApi> | null = null;

  static load(): Promise<TurnstileApi> {
    TurnstileLoader.script ??= new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = SCRIPT_URL;
      tag.async = true;
      tag.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile missing')));
      tag.onerror = () => reject(new Error('Turnstile failed to load'));
      document.head.append(tag);
    });

    return TurnstileLoader.script;
  }
}

export const humanCheckEnabled = SITE_KEY !== undefined;

/** A key that changes with each new form result, so a retry remounts the check and gets a fresh token. */
export function useRetryKey(result: unknown): number {
  const [key, setKey] = useState(0);
  const last = useRef(result);

  useEffect(() => {
    if (result !== last.current) {
      last.current = result;
      setKey((value) => value + 1);
    }
  }, [result]);

  return key;
}

/**
 * Cloudflare Turnstile bot check. Renders nothing when no site key is configured, which the API
 * accepts only in local environments. Remount it with a new key to get a fresh token after one was used.
 */
export function HumanCheck({ onToken }: { onToken: (token: string | undefined) => void }) {
  const holder = useRef<HTMLDivElement>(null);
  const callback = useRef(onToken);
  callback.current = onToken;

  useEffect(() => {
    const element = holder.current;
    if (!SITE_KEY || !element) {
      return;
    }

    let widgetId: string | null = null;
    let api: TurnstileApi | null = null;
    let active = true;

    TurnstileLoader.load()
      .then((turnstile) => {
        if (!active) {
          return;
        }

        api = turnstile;
        widgetId = turnstile.render(element, {
          sitekey: SITE_KEY,
          size: 'flexible',
          callback: (token: string) => callback.current(token),
          'expired-callback': () => callback.current(undefined),
          'error-callback': () => callback.current(undefined),
        });
      })
      .catch(() => callback.current(undefined));

    return () => {
      active = false;
      if (api && widgetId) {
        api.remove(widgetId);
      }
    };
  }, []);

  if (!SITE_KEY) {
    return null;
  }

  return <div ref={holder} className="min-h-16" />;
}
