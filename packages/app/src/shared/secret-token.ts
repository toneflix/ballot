/** Random bearer secrets. Only their SHA-256 digest is ever stored. */
export class SecretToken {
  static generate(bytes = 32): string {
    const buffer = new Uint8Array(bytes);
    crypto.getRandomValues(buffer);

    return SecretToken.toBase64Url(buffer);
  }

  static async digest(token: string): Promise<string> {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));

    return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  private static toBase64Url(bytes: Uint8Array): string {
    const binary = String.fromCharCode(...bytes);

    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
}
