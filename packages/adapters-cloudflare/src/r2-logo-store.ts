import type { LogoStore, StoredLogo } from '@ballot/app';

export class R2LogoStore implements LogoStore {
  constructor(private readonly bucket: R2Bucket) {}

  async put(key: string, body: ArrayBuffer, contentType: string): Promise<void> {
    await this.bucket.put(key, body, { httpMetadata: { contentType } });
  }

  async get(key: string): Promise<StoredLogo | null> {
    const object = await this.bucket.get(key);

    return object
      ? { body: object.body, contentType: object.httpMetadata?.contentType ?? 'application/octet-stream' }
      : null;
  }

  async delete(key: string): Promise<void> {
    await this.bucket.delete(key);
  }
}
