import { InvalidInputError } from '../../shared/errors';
import { CsvReader } from './csv';
import type { Table } from './table';
import { VcfReader } from './vcf';
import { XlsxReader } from './xlsx';

export const IMPORT_FORMATS = ['csv', 'vcf', 'xlsx'] as const;

export type ImportFormat = (typeof IMPORT_FORMATS)[number];

/** Recognizes an uploaded member list by its name and contents, and reads it into a table. */
export class ImportFile {
  static readonly MAX_BYTES = 5 * 1024 * 1024;

  static format(fileName: string, bytes: Uint8Array): ImportFormat {
    const extension = fileName.toLowerCase().split('.').at(-1);
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;

    if (extension === 'xlsx' && isZip) {
      return 'xlsx';
    }
    if (extension === 'vcf' || extension === 'vcard') {
      return 'vcf';
    }
    if (extension === 'csv' || extension === 'txt') {
      return 'csv';
    }

    throw new InvalidInputError('Upload a CSV, Excel (.xlsx) or VCF file.');
  }

  static read(format: ImportFormat, bytes: Uint8Array, sheet?: string | null): Table {
    switch (format) {
      case 'csv':
        return new CsvReader().read(bytes);
      case 'vcf':
        return new VcfReader().read(bytes);
      case 'xlsx':
        return new XlsxReader().read(bytes, sheet);
    }
  }
}
