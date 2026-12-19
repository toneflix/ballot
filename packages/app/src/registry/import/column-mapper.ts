import { InvalidInputError } from '../../shared/errors';
import type { MemberInput } from '../entities';
import type { ColumnMapping, ImportMapping, ImportTarget } from './entities';

const GUESSES: Array<[RegExp, ImportTarget]> = [
  [
    /^(full ?name|name|names|member name|member|first ?name|given ?name|surname|last ?name|other ?names?)$/,
    'full_name',
  ],
  [/^(e-?mail|e-?mail address|email id)$/, 'email'],
  [/^(phone|phone (no|number)|mobile|mobile (no|number)|tel|telephone|gsm|whatsapp|whatsapp (no|number))$/, 'phone'],
  [/^(member ?(id|no|number)|membership ?(id|no|number)|id|ref|reference|reg ?(no|number))$/, 'external_ref'],
];

/** Maps file columns to member fields, guessing from headers and from the mapping saved last time. */
export class ColumnMapper {
  static readonly MAX_ATTRIBUTE_NAME = 40;

  suggest(headers: string[], saved: ImportMapping | null, savedHeaders: string[] = []): ImportMapping {
    const used = new Set<ImportTarget>();

    const columns = headers.map((header, index): ColumnMapping => {
      const previous = saved?.columns.find((column) => savedHeaders[column.index] === header);
      if (previous && !this.taken(previous.target, used)) {
        used.add(previous.target);

        return { ...previous, index };
      }

      const normalized = header.trim().toLowerCase().replace(/[._]/g, ' ').replace(/\s+/g, ' ');
      const guess = GUESSES.find(([pattern]) => pattern.test(normalized))?.[1];
      if (guess && !this.taken(guess, used)) {
        used.add(guess);

        return { index, target: guess };
      }
      if (/^column \d+$/i.test(header)) {
        return { index, target: 'ignore' };
      }

      return { index, target: 'attribute', attribute: header.slice(0, ColumnMapper.MAX_ATTRIBUTE_NAME) };
    });

    return { columns };
  }

  validate(headers: string[], mapping: ImportMapping): ImportMapping {
    if (mapping.columns.length !== headers.length) {
      throw new InvalidInputError('Map every column of the file, or set it to ignore.');
    }

    const seen = new Set<string>();
    const columns = [...mapping.columns].sort((a, b) => a.index - b.index);
    columns.forEach((column, position) => {
      if (column.index !== position) {
        throw new InvalidInputError('Map every column of the file exactly once.');
      }
      if (column.target === 'attribute') {
        const name = column.attribute?.trim() ?? '';
        if (!name || name.length > ColumnMapper.MAX_ATTRIBUTE_NAME || seen.has(`attribute:${name}`)) {
          throw new InvalidInputError('Give every extra field its own short name.');
        }
        column.attribute = name;
        seen.add(`attribute:${name}`);
      } else if (column.target !== 'ignore' && column.target !== 'full_name') {
        if (seen.has(column.target)) {
          throw new InvalidInputError('Map only one column to each of email, phone and member number.');
        }
        seen.add(column.target);
      }
    });

    if (!columns.some((column) => column.target === 'full_name')) {
      throw new InvalidInputError('Map at least one column to the member’s name.');
    }

    return { columns };
  }

  apply(mapping: ImportMapping, cells: string[]): MemberInput {
    const input: MemberInput & { attributes: Record<string, string> } = { attributes: {} };
    const name: string[] = [];

    for (const column of mapping.columns) {
      const value = cells[column.index]?.trim() ?? '';
      if (!value) {
        continue;
      }

      if (column.target === 'full_name') {
        name.push(value);
      } else if (column.target === 'attribute' && column.attribute) {
        input.attributes[column.attribute] = value;
      } else if (column.target !== 'ignore' && column.target !== 'attribute') {
        input[column.target] = value;
      }
    }
    input.full_name = name.join(' ');

    return input;
  }

  private taken(target: ImportTarget, used: Set<ImportTarget>): boolean {
    return target !== 'attribute' && target !== 'ignore' && target !== 'full_name' && used.has(target);
  }
}
