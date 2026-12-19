import type { FileStore, StoredFile, UploadedFile } from '@ballot/app';

/** Uploaded files, photos and logos in R2, private to the API. */
export class R2FileStore implements FileStore {
  constructor(private readonly bucket: R2Bucket) {}

  async put(key: string, file: UploadedFile): Promise<void> {
    await this.bucket.put(key, file.body, { httpMetadata: { contentType: file.contentType } });
  }

  async get(key: string): Promise<StoredFile | null> {
    const object = await this.bucket.get(key);

    return object
      ? { body: object.body, contentType: object.httpMetadata?.contentType ?? 'application/octet-stream' }
      : null;
  }

  async delete(key: string): Promise<void> {
    await this.bucket.delete(key);
  }
}
