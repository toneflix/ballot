import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { KeyMatch, MemberRecord } from '../src/registry/entities';
import { ColumnMapper } from '../src/registry/import/column-mapper';
import { RowClassifier } from '../src/registry/import/row-classifier';
import { CsvReader } from '../src/registry/parsers/csv';
import { ImportFile } from '../src/registry/parsers/import-file';
import { VcfReader } from '../src/registry/parsers/vcf';
import { XlsxReader } from '../src/registry/parsers/xlsx';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('CsvReader', () => {
  it('reads quoted cells, semicolons and line numbers', () => {
    const table = new CsvReader().read(bytes('\uFEFFName;Note\r\n"Doe; Jane";"said ""hi""\nthere"\r\n\r\nAda;x\r\n'));

    expect(table.headers).toEqual(['Name', 'Note']);
    expect(table.rows).toEqual([
      { number: 2, cells: ['Doe; Jane', 'said "hi"\nthere'] },
      { number: 5, cells: ['Ada', 'x'] },
    ]);
  });

  it('falls back to Windows-1252', () => {
    const table = new CsvReader().read(new Uint8Array([0x4e, 0x61, 0x6d, 0x65, 0x0a, 0x4f, 0x91, 0x42, 0x65, 0xe9]));

    expect(table.rows[0]?.cells[0]).toBe('O\u2018Beé');
  });
});

describe('VcfReader', () => {
  it('unfolds lines and keeps the first email and phone as primary', () => {
    const table = new VcfReader().read(
      bytes('BEGIN:VCARD\nFN:Ada\nEMAIL:a@x.org\nEMAIL:b@x.org\nTEL:tel:+2348030000001\nNOTE:lo\n ng\nEND:VCARD\n'),
    );

    expect(table.rows[0]?.cells.slice(0, 4)).toEqual(['Ada', 'a@x.org', '+2348030000001', 'b@x.org']);
  });
});

describe('ImportFile', () => {
  it('needs a known extension and a real workbook for .xlsx', () => {
    expect(ImportFile.format('list.CSV', bytes('a'))).toBe('csv');
    expect(() => ImportFile.format('list.xlsx', bytes('not a zip'))).toThrow();
    expect(() => ImportFile.format('list.pdf', bytes('a'))).toThrow();
  });
});

describe('ColumnMapper', () => {
  const mapper = new ColumnMapper();

  it('guesses targets and joins several name columns', () => {
    const mapping = mapper.suggest(
      ['First Name', 'Surname', 'E-mail', 'Mobile', 'Member No', 'House', 'Column 7'],
      null,
    );

    expect(mapping.columns.map((column) => column.target)).toEqual([
      'full_name',
      'full_name',
      'email',
      'phone',
      'external_ref',
      'attribute',
      'ignore',
    ]);
    expect(mapper.apply(mapping, ['Ada', 'Obi', 'a@x.org', '', '', 'Blue', 'x'])).toEqual({
      full_name: 'Ada Obi',
      email: 'a@x.org',
      attributes: { House: 'Blue' },
    });
  });

  it('refuses a mapping with no name or two email columns', () => {
    expect(() => mapper.validate(['A'], { columns: [{ index: 0, target: 'email' }] })).toThrow();
    expect(() =>
      mapper.validate(['A', 'B', 'C'], {
        columns: [
          { index: 0, target: 'full_name' },
          { index: 1, target: 'email' },
          { index: 2, target: 'email' },
        ],
      }),
    ).toThrow();
  });
});

describe('XlsxReader', () => {
  const workbook = (sheet: string, extra: Record<string, Uint8Array> = {}) =>
    zipSync({
      'xl/workbook.xml': bytes('<workbook><sheets><sheet name="Members" r:id="rId1"/></sheets></workbook>'),
      'xl/_rels/workbook.xml.rels': bytes(
        '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      ),
      'xl/worksheets/sheet1.xml': bytes(`<worksheet><sheetData>${sheet}</sheetData></worksheet>`),
      ...extra,
    });
  const cell = (ref: string, text: string) => `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`;

  it('keeps row numbers when an empty row is self-closed', () => {
    const table = new XlsxReader().read(
      workbook(`<row r="1">${cell('A1', 'Name')}</row><row r="2" ht="20"/><row r="3">${cell('A3', 'Ada')}</row>`),
    );

    expect(table.rows).toEqual([{ number: 3, cells: ['Ada'] }]);
  });

  it('reads elements with a namespace prefix', () => {
    const prefixed = zipSync({
      'xl/workbook.xml': bytes('<x:workbook><x:sheets><x:sheet name="One" r:id="rId1"/></x:sheets></x:workbook>'),
      'xl/_rels/workbook.xml.rels': bytes(
        '<Relationships><Relationship Id="rId1" Target="/xl/worksheets/sheet1.xml"/></Relationships>',
      ),
      'xl/sharedStrings.xml': bytes('<x:sst><x:si><x:t>Name</x:t></x:si><x:si><x:t>Ada</x:t></x:si></x:sst>'),
      'xl/worksheets/sheet1.xml': bytes(
        '<x:worksheet><x:sheetData><x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c></x:row>' +
          '<x:row r="2"><x:c r="A2" t="s"><x:v>1</x:v></x:c></x:row></x:sheetData></x:worksheet>',
      ),
    });

    expect(new XlsxReader().read(prefixed)).toMatchObject({ headers: ['Name'], rows: [{ number: 2, cells: ['Ada'] }] });
  });

  it('refuses a workbook that inflates past the limit', () => {
    const padding = new Uint8Array(17 * 1024 * 1024);
    const sheet = `<row r="1">${cell('A1', 'Name')}</row><row r="2">${cell('A2', 'Ada')}</row>`;

    expect(() => new XlsxReader().read(workbook(sheet, { 'xl/sharedStrings.xml': padding }))).toThrow(/too large/);
    expect(new XlsxReader().read(workbook(sheet, { 'xl/media/big.xml': padding })).rows).toHaveLength(1);
  });
});

describe('RowClassifier', () => {
  const record = (fields: Partial<MemberRecord>): MemberRecord => ({
    full_name: 'X',
    email: null,
    phone: null,
    external_ref: null,
    attributes: {},
    issues: [],
    valid: true,
    ...fields,
  });
  const member = (memberId: string, value: string): KeyMatch => ({ kind: 'emails', value, memberId });

  it('marks repeats and registry matches', () => {
    const classifier = new RowClassifier(
      [{ kind: 'phones', value: '+1', rowNumber: 2, memberId: null }],
      [member('m1', 'a@x.org'), member('m2', 'b@x.org')],
    );

    expect(classifier.classify(record({ phone: '+1' }), 10).status).toBe('duplicate');
    expect(classifier.classify(record({ email: 'a@x.org' }), 11)).toMatchObject({
      status: 'update',
      matchMemberId: 'm1',
    });
    expect(classifier.classify(record({ email: 'a@x.org' }), 12)).toMatchObject({
      status: 'duplicate',
      matchRowNumber: 11,
    });
    expect(classifier.classify(record({ email: 'b@x.org', phone: '+9' }), 13).status).toBe('update');
    expect(classifier.classify(record({ email: 'c@x.org' }), 14).status).toBe('new');
    expect(classifier.classify(record({ valid: false }), 15).status).toBe('invalid');
  });

  it('points every duplicate at the first row of its group', () => {
    const classifier = new RowClassifier([], []);

    classifier.classify(record({ email: 'a@x.org' }), 2);
    expect(classifier.classify(record({ email: 'a@x.org', phone: '+1' }), 3).matchRowNumber).toBe(2);
    expect(classifier.classify(record({ phone: '+1' }), 4).matchRowNumber).toBe(2);
  });

  it('refuses a row that would merge into a group matched to another member', () => {
    const classifier = new RowClassifier([], [member('n1', 'b@x.org')]);

    classifier.classify(record({ phone: '+1' }), 2);
    expect(classifier.classify(record({ phone: '+1', email: 'b@x.org' }), 3).issues).toMatchObject([
      { code: 'ambiguous_match' },
    ]);
  });

  it('refuses a row whose keys belong to different members', () => {
    const classifier = new RowClassifier([], [member('m1', 'a@x.org'), member('m2', 'a@x.org')]);

    expect(classifier.classify(record({ email: 'a@x.org' }), 2)).toMatchObject({
      status: 'invalid',
      issues: [{ code: 'ambiguous_match' }],
    });
  });
});
