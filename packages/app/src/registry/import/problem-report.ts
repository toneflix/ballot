import type { User } from '../../shared/entities';
import type { ImportRowRepository } from '../ports';
import type { ImportRow } from './entities';
import type { ImportAccess } from './import-access';

const ISSUE_TEXT: Record<string, string> = {
  name_missing: 'Name missing',
  name_too_long: 'Name too long',
  email_invalid: 'Bad email',
  phone_invalid: 'Bad phone',
  external_ref_too_long: 'Member number too long',
  attribute_too_long: 'Extra field too long',
  too_many_attributes: 'Too many extra fields',
  no_contact: 'No contact, umpire review',
  phone_reformatted: 'Phone reformatted',
  ambiguous_match: 'Matches two registry members',
};

/** Streams the rows that need a look as CSV, one page at a time. */
export class ImportProblemReport {
  static readonly PAGE_SIZE = 100;

  constructor(
    private readonly importAccess: ImportAccess,
    private readonly rows: ImportRowRepository,
  ) {}

  async open(user: User, jobId: string): Promise<{ fileName: string; lines: AsyncGenerator<string> }> {
    const job = await this.importAccess.find(user, jobId);

    return { fileName: `${job.fileName.replace(/\.\w+$/, '')}-problems.csv`, lines: this.lines(job.id) };
  }

  private async *lines(jobId: string): AsyncGenerator<string> {
    yield this.csv(['Row', 'Name', 'Email', 'Phone', 'Member number', 'Status', 'Problem', 'Same as row']);

    let cursor: string | undefined;
    do {
      const page = await this.rows.list(jobId, 'needs_review', { limit: ImportProblemReport.PAGE_SIZE, cursor });
      for (const row of page.items) {
        yield this.csv(this.cells(row));
      }
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
  }

  private cells(row: ImportRow): string[] {
    return [
      String(row.rowNumber),
      row.fullName ?? row.input.full_name ?? '',
      row.email ?? row.input.email ?? '',
      row.phone ?? row.input.phone ?? '',
      row.externalRef ?? row.input.external_ref ?? '',
      row.status,
      row.issues.map((issue) => ISSUE_TEXT[issue.code] ?? issue.code).join('; '),
      row.matchRowNumber === null ? '' : String(row.matchRowNumber),
    ];
  }

  /** Quotes every cell and defuses leading formula characters so spreadsheets show text as text. */
  private csv(cells: string[]): string {
    return `${cells.map((cell) => `"${cell.replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`).join(',')}\r\n`;
  }
}
