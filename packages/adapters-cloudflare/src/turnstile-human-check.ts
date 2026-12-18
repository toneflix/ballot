import type { HumanCheck } from '@ballot/app';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Verifies Turnstile tokens. Without a secret key every request passes when `allowWithoutKey` is set
 * (local development and tests) and fails otherwise.
 */
export class TurnstileHumanCheck implements HumanCheck {
  constructor(
    private readonly secretKey: string | undefined,
    private readonly allowWithoutKey: boolean,
  ) {}

  async verify(token: string | undefined, ip: string | null): Promise<boolean> {
    if (!this.secretKey) {
      return this.allowWithoutKey;
    }
    if (!token) {
      return false;
    }

    const body = new FormData();
    body.append('secret', this.secretKey);
    body.append('response', token);
    if (ip) {
      body.append('remoteip', ip);
    }

    const response = await fetch(SITEVERIFY_URL, { method: 'POST', body });
    if (!response.ok) {
      return false;
    }

    return ((await response.json()) as { success?: boolean }).success === true;
  }
}
