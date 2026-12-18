import { InvalidInputError } from '../../shared/errors';

export interface TableRow {
  /** Where the row sits in the source: the spreadsheet or line row, or the card's position in a VCF. */
  number: number;
  cells: string[];
}

/** A file read into a header and rows of text cells. */
export interface Table {
  headers: string[];
  rows: TableRow[];
  /** Sheet names, for workbooks. */
  sheets: string[];
  sheet: string | null;
}

export const TableLimits = {
  MAX_ROWS: 20_000,
  MAX_COLUMNS: 50,
  MAX_CELL_LENGTH: 1000,
} as const;

/** Builds a table from raw rows: the first non-empty row is the header, empty rows are dropped. */
export function tableFrom(rows: TableRow[], sheets: string[] = [], sheet: string | null = null): Table {
  const filled = rows
    .map((row) => ({
      number: row.number,
      cells: row.cells
        .slice(0, TableLimits.MAX_COLUMNS)
        .map((cell) => cell.trim().slice(0, TableLimits.MAX_CELL_LENGTH)),
    }))
    .filter((row) => row.cells.some((cell) => cell !== ''));

  const [header, ...data] = filled;
  if (!header) {
    throw new InvalidInputError('The file has no rows. Add a header row and at least one member.');
  }
  if (data.length > TableLimits.MAX_ROWS) {
    throw new InvalidInputError(`Files can hold up to ${TableLimits.MAX_ROWS.toLocaleString('en')} members.`);
  }

  const width = Math.max(header.cells.length, ...data.slice(0, 50).map((row) => row.cells.length));
  const headers = Array.from({ length: width }, (_, index) => header.cells[index] || `Column ${index + 1}`);

  return { headers, rows: data, sheets, sheet };
}
