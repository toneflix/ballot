import { InvalidInputError } from '../shared/errors';

const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'] as const;

type LogoType = (typeof TYPES)[number];

/** An uploaded logo checked for size, declared type and matching contents. */
export class LogoFile {
  static readonly MAX_BYTES = 1024 * 1024;

  /** SVG features that can run code or load other content. Logos are also served under a sandbox CSP. */
  private static readonly ACTIVE_SVG =
    /<script|<foreignobject|<iframe|<embed|<object|<a[\s>]|<set[\s>]|<animate|<use[\s>]|<!entity|[\s/"']on[a-z]+\s*=|javascript:|data:|&#/;

  private constructor(
    readonly body: ArrayBuffer,
    readonly contentType: LogoType,
  ) {}

  /** Reads a request body, refusing it as soon as it passes the size limit. */
  static async readBounded(stream: ReadableStream<Uint8Array> | null): Promise<ArrayBuffer> {
    if (!stream) {
      throw new InvalidInputError('Upload a PNG, JPEG, WebP or SVG image.');
    }

    const chunks: Uint8Array[] = [];
    let size = 0;

    for await (const chunk of stream as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength;
      if (size > LogoFile.MAX_BYTES) {
        throw new InvalidInputError('The logo must be smaller than 1 MB.');
      }
      chunks.push(chunk);
    }

    const body = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }

    return body.buffer;
  }

  static read(body: ArrayBuffer, contentType: string): LogoFile {
    const type = contentType.split(';')[0]?.trim().toLowerCase() as LogoType;
    if (!TYPES.includes(type)) {
      throw new InvalidInputError('Upload a PNG, JPEG, WebP or SVG image.');
    }
    if (body.byteLength === 0 || body.byteLength > LogoFile.MAX_BYTES) {
      throw new InvalidInputError('The logo must be smaller than 1 MB.');
    }
    if (!LogoFile.contentMatches(new Uint8Array(body), type)) {
      throw new InvalidInputError('The file does not look like the image type it claims to be.');
    }

    return new LogoFile(body, type);
  }

  private static contentMatches(bytes: Uint8Array, type: LogoType): boolean {
    const starts = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte);

    switch (type) {
      case 'image/png':
        return starts(0x89, 0x50, 0x4e, 0x47);
      case 'image/jpeg':
        return starts(0xff, 0xd8, 0xff);
      case 'image/webp':
        return starts(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
      case 'image/svg+xml': {
        let text: string;
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).toLowerCase();
        } catch {
          return false;
        }

        return text.includes('<svg') && !LogoFile.ACTIVE_SVG.test(text);
      }
    }
  }
}
