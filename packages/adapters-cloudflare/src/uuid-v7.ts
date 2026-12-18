import type { IdGenerator } from '@ballot/app';

/** RFC 9562 UUIDv7: a millisecond timestamp followed by random bits, so ids sort by creation time. */
export class UuidV7 implements IdGenerator {
  next(): string {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);

    let timestamp = BigInt(Date.now());
    for (let index = 5; index >= 0; index--) {
      bytes[index] = Number(timestamp & 0xffn);
      timestamp >>= 8n;
    }
    bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

    const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
}
