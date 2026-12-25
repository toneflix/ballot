import type { Schemas } from '@ballot/api-client';

type Issue = Schemas['MemberIssue'];

export const IMPORT_STATUS_LABELS: Record<Schemas['ImportJob']['status'], string> = {
  mapping: 'Match your columns next',
  staging: 'Checking rows',
  review: 'Ready to review',
  committing: 'Saving',
  committed: 'Imported',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

export const TARGET_LABELS: Record<Schemas['ColumnMapping']['target'], string> = {
  full_name: 'Full name',
  email: 'Email',
  phone: 'Phone',
  external_ref: 'Member number',
  attribute: 'Extra detail',
  ignore: 'Ignore',
};

const ISSUE_TEXT: Record<string, string> = {
  name_missing: 'Name is missing',
  name_too_long: 'Name is too long',
  email_invalid: 'Email is not valid',
  phone_invalid: 'Phone number is not valid',
  external_ref_too_long: 'Member number is too long',
  attribute_too_long: 'One of the details is too long',
  too_many_attributes: 'Too many extra details',
  no_contact: 'No email or phone',
  phone_reformatted: 'Phone number tidied up',
  ambiguous_match: 'Matches more than one member',
};

export function issueText(issue: Issue): string {
  return ISSUE_TEXT[issue.code] ?? issue.code.replaceAll('_', ' ');
}

/** Imports that are still moving on their own and need polling. */
export function isRunning(status: Schemas['ImportJob']['status']): boolean {
  return status === 'staging' || status === 'committing';
}
