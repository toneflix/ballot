import { type Table, type TableRow, tableFrom } from './table';
import { decodeText } from './text-decoding';

/** Reads CSV with a header row, comma or semicolon separated, UTF-8 or Windows-1252. */
export class CsvReader {
  read(bytes: Uint8Array): Table {
    const text = decodeText(bytes);

    return tableFrom(this.rows(text, this.delimiter(text)));
  }

  /** Picks the separator that appears more often in the first line, outside quotes. */
  private delimiter(text: string): ',' | ';' {
    let commas = 0;
    let semicolons = 0;
    let quoted = false;

    for (const char of text) {
      if (char === '"') {
        quoted = !quoted;
      } else if (!quoted && (char === '\n' || char === '\r')) {
        break;
      } else if (!quoted && char === ',') {
        commas++;
      } else if (!quoted && char === ';') {
        semicolons++;
      }
    }

    return semicolons > commas ? ';' : ',';
  }

  private rows(text: string, delimiter: string): TableRow[] {
    const rows: TableRow[] = [];
    let cells: string[] = [];
    let cell = '';
    let quoted = false;
    let line = 1;
    let rowStart = 1;

    const endRow = () => {
      cells.push(cell);
      rows.push({ number: rowStart, cells });
      cells = [];
      cell = '';
      rowStart = line;
    };

    for (let index = 0; index < text.length; index++) {
      const char = text[index];

      if (quoted) {
        if (char === '"' && text[index + 1] === '"') {
          cell += '"';
          index++;
        } else if (char === '"') {
          quoted = false;
        } else {
          if (char === '\n') {
            line++;
          }
          cell += char;
        }
      } else if (char === '"' && cell === '') {
        quoted = true;
      } else if (char === delimiter) {
        cells.push(cell);
        cell = '';
      } else if (char === '\n' || char === '\r') {
        if (char === '\r' && text[index + 1] === '\n') {
          index++;
        }
        line++;
        endRow();
      } else {
        cell += char;
      }
    }

    if (cell !== '' || cells.length > 0) {
      endRow();
    }

    return rows;
  }
}
