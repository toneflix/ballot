import type { KeyMatch, MatchKeys, MemberIssue, MemberRecord } from '../entities';
import type { ImportRowStatus } from './entities';

export interface Classification {
  status: ImportRowStatus;
  matchMemberId: string | null;
  matchRowNumber: number | null;
  issues: MemberIssue[];
}

type KeyKind = keyof MatchKeys;

/** The first row of an earlier group holding a key, and the registry member that group matched. */
export interface EarlierRow {
  kind: KeyKind;
  value: string;
  rowNumber: number;
  memberId: string | null;
}

const KEY_FIELDS: Array<[KeyKind, 'email' | 'phone' | 'external_ref']> = [
  ['emails', 'email'],
  ['phones', 'phone'],
  ['externalRefs', 'external_ref'],
];

/**
 * Sorts cleaned rows into new, update (matches one registry member), duplicate (repeats an earlier
 * row of the same file) and invalid. Rows are matched by email, phone or member number. A duplicate
 * always points at the first row of its group, so merges never chain through other duplicates. A row
 * that links two groups, or two registry members, is ambiguous and left for the admin to fix.
 */
export class RowClassifier {
  private readonly earlier = new Map<string, number>();
  private readonly groupMembers = new Map<number, string | null>();
  private readonly holders = new Map<string, Set<string>>();

  constructor(earlierRows: EarlierRow[], registry: KeyMatch[]) {
    for (const row of earlierRows) {
      this.remember(row.kind, row.value, row.rowNumber);
      this.groupMembers.set(row.rowNumber, row.memberId);
    }
    for (const match of registry) {
      const key = `${match.kind}:${match.value}`;
      this.holders.set(key, (this.holders.get(key) ?? new Set()).add(match.memberId));
    }
  }

  static keys(records: MemberRecord[]): MatchKeys {
    const keys: MatchKeys = { emails: [], phones: [], externalRefs: [] };
    for (const record of records.filter((candidate) => candidate.valid)) {
      for (const [kind, field] of KEY_FIELDS) {
        const value = record[field];
        if (value) {
          keys[kind].push(value);
        }
      }
    }

    return keys;
  }

  /** Classifies the next row. Call in file order so later rows see earlier ones as duplicates. */
  classify(record: MemberRecord, rowNumber: number): Classification {
    if (!record.valid) {
      return { status: 'invalid', matchMemberId: null, matchRowNumber: null, issues: record.issues };
    }

    const matches = new Set(
      KEY_FIELDS.flatMap(([kind, field]) => {
        const value = record[field];

        return value ? [...(this.holders.get(`${kind}:${value}`) ?? [])] : [];
      }),
    );
    const groups = new Set(
      KEY_FIELDS.map(([kind, field]) => {
        const value = record[field];

        return value ? this.earlier.get(`${kind}:${value}`) : undefined;
      }).filter((row): row is number => row !== undefined),
    );
    const matchMemberId = [...matches][0] ?? null;
    const matchRowNumber = groups.size > 0 ? Math.min(...groups) : null;
    const otherMember =
      matchRowNumber !== null && matchMemberId !== null && this.groupMembers.get(matchRowNumber) !== matchMemberId;
    if (matches.size > 1 || groups.size > 1 || otherMember) {
      return {
        status: 'invalid',
        matchMemberId: null,
        matchRowNumber: null,
        issues: [...record.issues, { code: 'ambiguous_match', field: 'contact', severity: 'error' }],
      };
    }

    for (const [kind, field] of KEY_FIELDS) {
      const value = record[field];
      if (value) {
        this.remember(kind, value, matchRowNumber ?? rowNumber);
      }
    }

    if (matchRowNumber === null) {
      this.groupMembers.set(rowNumber, matchMemberId);
    }

    const status: ImportRowStatus = matchRowNumber !== null ? 'duplicate' : matchMemberId ? 'update' : 'new';

    return { status, matchMemberId, matchRowNumber, issues: record.issues };
  }

  private remember(kind: KeyKind, value: string, rowNumber: number): void {
    const key = `${kind}:${value}`;
    const known = this.earlier.get(key);
    if (known === undefined || rowNumber < known) {
      this.earlier.set(key, rowNumber);
    }
  }
}
