import { InvalidInputError } from '../../shared/errors';
import { type Table, tableFrom } from './table';
import { decodeText } from './text-decoding';

const HEADERS = ['Name', 'Email', 'Phone', 'Other emails', 'Other phones', 'Organization'];

/** Reads vCard 3.0 and 4.0 files. FN is the name; the first EMAIL and TEL are the primary contacts. */
export class VcfReader {
  read(bytes: Uint8Array): Table {
    const lines = decodeText(bytes)
      .replace(/\r\n?/g, '\n')
      .replace(/\n[ \t]/g, '')
      .split('\n');

    const rows = [{ number: 0, cells: HEADERS }];
    let card: Map<string, string[]> | null = null;

    for (const line of lines) {
      const property = this.property(line);
      if (!property) {
        continue;
      }

      if (property.name === 'BEGIN' && property.value.toUpperCase() === 'VCARD') {
        card = new Map();
      } else if (property.name === 'END' && card) {
        rows.push({ number: rows.length, cells: this.cells(card) });
        card = null;
      } else if (card) {
        card.set(property.name, [...(card.get(property.name) ?? []), property.value]);
      }
    }

    if (rows.length === 1) {
      throw new InvalidInputError('No contacts were found in this VCF file.');
    }

    return tableFrom(rows);
  }

  private property(line: string): { name: string; value: string } | null {
    const colon = line.indexOf(':');
    if (colon <= 0) {
      return null;
    }

    const name = (line.slice(0, colon).split(';')[0] ?? '').split('.').at(-1)?.toUpperCase() ?? '';

    return { name, value: this.unescape(line.slice(colon + 1)) };
  }

  private cells(card: Map<string, string[]>): string[] {
    const [email = '', ...otherEmails] = card.get('EMAIL') ?? [];
    const [phone = '', ...otherPhones] = card.get('TEL') ?? [];
    const name = card.get('FN')?.[0] || this.structuredName(card.get('N')?.[0]);

    return [
      name,
      email,
      phone.replace(/^tel:/i, ''),
      otherEmails.join(', '),
      otherPhones.map((value) => value.replace(/^tel:/i, '')).join(', '),
      (card.get('ORG')?.[0] ?? '').replace(/;/g, ' ').trim(),
    ];
  }

  /** N is Family;Given;Additional;Prefix;Suffix. */
  private structuredName(value: string | undefined): string {
    const [family = '', given = '', additional = ''] = (value ?? '').split(';');

    return [given, additional, family].filter(Boolean).join(' ');
  }

  private unescape(value: string): string {
    return value.replace(/\\([\\,;nN])/g, (_, char: string) => (char === 'n' || char === 'N' ? ' ' : char));
  }
}
