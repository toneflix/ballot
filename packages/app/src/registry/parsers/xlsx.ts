import { Unzip, UnzipInflate } from 'fflate';
import { InvalidInputError } from '../../shared/errors';
import { type Table, type TableRow, tableFrom } from './table';

/**
 * Most XML inflated from one workbook across all its parts, counted as it is produced. Joining and decoding
 * hold about three more copies, which keeps a read well inside a Worker's 128 MB.
 */
const MAX_INFLATED_BYTES = 16 * 1024 * 1024;

/** An optional namespace prefix, such as `x:`, which some exporters put on every element. */
const NS = '(?:[\\w.-]+:)?';

const tag = (source: string) => new RegExp(source.replaceAll('NS', NS), 'g');

const INDEX_PARTS = ['xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/sharedStrings.xml'];

/** Reads one sheet of an .xlsx workbook: the first by default, or the one named. */
export class XlsxReader {
  read(bytes: Uint8Array, sheetName?: string | null): Table {
    const budget = { left: MAX_INFLATED_BYTES };
    const parts = this.unzip(bytes, (name) => INDEX_PARTS.includes(name), budget);
    const sheets = this.sheets(parts);
    const chosen = sheetName ? sheets.find((sheet) => sheet.name === sheetName) : sheets[0];
    if (!chosen) {
      throw new InvalidInputError(sheetName ? `There is no sheet named ${sheetName}.` : 'The workbook has no sheets.');
    }

    const xml = this.unzip(bytes, (name) => name === chosen.path, budget).get(chosen.path);
    if (xml === undefined) {
      throw new InvalidInputError(`The sheet ${chosen.name} could not be read.`);
    }

    return tableFrom(
      this.rows(xml, this.sharedStrings(parts.get('xl/sharedStrings.xml'))),
      sheets.map((sheet) => sheet.name),
      chosen.name,
    );
  }

  /** Inflates only the wanted parts, stopping once the bytes actually produced pass the limit. */
  private unzip(bytes: Uint8Array, wanted: (name: string) => boolean, budget: { left: number }): Map<string, string> {
    const chunks = new Map<string, Uint8Array[]>();
    let tooLarge = false;

    const unzip = new Unzip((file) => {
      if (!wanted(file.name)) {
        return;
      }

      const parts: Uint8Array[] = [];
      chunks.set(file.name, parts);
      file.ondata = (error, data) => {
        if (error) {
          throw error;
        }

        budget.left -= data.length;
        if (budget.left < 0) {
          tooLarge = true;
          file.terminate();
          return;
        }
        parts.push(data);
      };
      file.start();
    });
    unzip.register(UnzipInflate);

    try {
      unzip.push(bytes, true);
    } catch {
      throw new InvalidInputError(
        'This is not a readable .xlsx file. Save it as Excel Workbook (.xlsx) and try again.',
      );
    }
    if (tooLarge) {
      throw new InvalidInputError('This workbook is too large to read. Save the member list alone and try again.');
    }

    const decoder = new TextDecoder();

    return new Map([...chunks].map(([name, parts]) => [name, decoder.decode(XlsxReader.joined(parts))]));
  }

  private static joined(parts: Uint8Array[]): Uint8Array {
    const whole = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
    let at = 0;
    for (const part of parts) {
      whole.set(part, at);
      at += part.length;
    }

    return whole;
  }

  private sheets(parts: Map<string, string>): Array<{ name: string; path: string }> {
    const targets = new Map(
      [...(parts.get('xl/_rels/workbook.xml.rels') ?? '').matchAll(tag('<NSRelationship\\b([^>]*)\\/?>'))].map(
        (match) => {
          const attributes = this.attributes(match[1] ?? '');
          const target = (attributes.Target ?? '').replace(/^\/?xl\//, '').replace(/^\//, '');

          return [attributes.Id ?? '', `xl/${target}`];
        },
      ),
    );

    return [...(parts.get('xl/workbook.xml') ?? '').matchAll(tag('<NSsheet\\b([^>]*)\\/?>'))].map((match) => {
      const attributes = this.attributes(match[1] ?? '');

      return { name: XmlText.decode(attributes.name ?? ''), path: targets.get(attributes['r:id'] ?? '') ?? '' };
    });
  }

  private sharedStrings(xml: string | undefined): string[] {
    if (!xml) {
      return [];
    }

    return [...xml.matchAll(tag('<NSsi>([\\s\\S]*?)<\\/NSsi>'))].map((match) => XmlText.runs(match[1] ?? ''));
  }

  private rows(xml: string, strings: string[]): TableRow[] {
    return [...xml.matchAll(tag('<NSrow\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/NSrow>)'))].map((row, index) => {
      const number = Number(this.attributes(row[1] ?? '').r ?? index + 1);
      const cells: string[] = [];

      for (const cell of (row[2] ?? '').matchAll(tag('<NSc\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/NSc>)'))) {
        const attributes = this.attributes(cell[1] ?? '');
        const column = this.columnIndex(attributes.r ?? '') ?? cells.length;
        if (column >= 0 && column < 1000) {
          cells[column] = this.value(attributes.t, cell[2] ?? '', strings);
        }
      }

      return { number, cells: Array.from(cells, (cell) => cell ?? '') };
    });
  }

  private value(type: string | undefined, inner: string, strings: string[]): string {
    const raw = new RegExp(`<${NS}v>([\\s\\S]*?)<\\/${NS}v>`).exec(inner)?.[1] ?? '';

    switch (type) {
      case 's':
        return strings[Number(raw)] ?? '';
      case 'inlineStr':
        return XmlText.runs(new RegExp(`<${NS}is>([\\s\\S]*?)<\\/${NS}is>`).exec(inner)?.[1] ?? '');
      case 'b':
        return raw === '1' ? 'TRUE' : 'FALSE';
      default:
        return XmlText.decode(raw);
    }
  }

  /** A1 style reference to a zero-based column index. */
  private columnIndex(reference: string): number | null {
    const letters = /^[A-Z]+/.exec(reference)?.[0];
    if (!letters) {
      return null;
    }

    return [...letters].reduce((total, letter) => total * 26 + (letter.charCodeAt(0) - 64), 0) - 1;
  }

  private attributes(source: string): Record<string, string> {
    return Object.fromEntries([...source.matchAll(/([\w:]+)="([^"]*)"/g)].map((match) => [match[1], match[2]]));
  }
}

const XmlText = {
  /** Joins the text runs of a shared or inline string, skipping phonetic hints. */
  runs(xml: string): string {
    return [...xml.replace(tag('<NSrPh\\b[\\s\\S]*?<\\/NSrPh>'), '').matchAll(tag('<NSt\\b[^>]*>([\\s\\S]*?)<\\/NSt>'))]
      .map((match) => XmlText.decode(match[1] ?? ''))
      .join('');
  },

  decode(text: string): string {
    return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, code: string) => {
      const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
      if (code.startsWith('#x') || code.startsWith('#X')) {
        return String.fromCodePoint(Number.parseInt(code.slice(2), 16));
      }
      if (code.startsWith('#')) {
        return String.fromCodePoint(Number(code.slice(1)));
      }

      return named[code.toLowerCase()] ?? entity;
    });
  },
};
