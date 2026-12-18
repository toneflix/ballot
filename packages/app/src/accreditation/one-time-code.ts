import { SecretToken } from '../shared/secret-token';

/** Numeric one-time codes. Only a digest bound to the challenge id is stored. */
export class OneTimeCode {
  static generate(digits: number): string {
    const values = new Uint32Array(digits);
    crypto.getRandomValues(values);

    return [...values].map((value) => String(value % 10)).join('');
  }

  static digest(challengeId: string, code: string): Promise<string> {
    return SecretToken.digest(`${challengeId}:${code.trim()}`);
  }
}
