/** A person the workspace knows about. Kept once per workspace and reused across its elections. */
export interface Member {
  id: string;
  workspaceId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  externalRef: string | null;
  attributes: Record<string, string>;
  sample: boolean;
  createdAt: string;
  updatedAt: string | null;
}

/** Member fields as typed or imported, before cleaning. Names match the domain core. */
export interface MemberInput {
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  external_ref?: string | null;
  attributes?: Record<string, string>;
}

export type IssueSeverity = 'error' | 'warning' | 'notice';

export type IssueCode =
  | 'name_missing'
  | 'name_too_long'
  | 'email_invalid'
  | 'phone_invalid'
  | 'external_ref_too_long'
  | 'attribute_too_long'
  | 'too_many_attributes'
  | 'no_contact'
  | 'phone_reformatted'
  | 'ambiguous_match';

export interface MemberIssue {
  code: IssueCode;
  field: string;
  severity: IssueSeverity;
}

/** A member after the domain core cleaned and checked it. */
export interface MemberRecord {
  full_name: string | null;
  email: string | null;
  phone: string | null;
  external_ref: string | null;
  attributes: Record<string, string>;
  issues: MemberIssue[];
  valid: boolean;
}

/** The contact keys two records are matched on. */
export interface MatchKeys {
  emails: string[];
  phones: string[];
  externalRefs: string[];
}

/** A registry member holding one match key. */
export interface KeyMatch {
  kind: keyof MatchKeys;
  value: string;
  memberId: string;
}

export interface RegistrySummary {
  total: number;
  reachableByEmail: number;
  phoneOnly: number;
  noContact: number;
}

export type VoterStatus = 'listed' | 'removed';

export interface VoterListEntry {
  id: string;
  electionId: string;
  memberId: string;
  status: VoterStatus;
  createdAt: string;
}

export interface VoterListMember extends VoterListEntry {
  member: Pick<Member, 'fullName' | 'email' | 'phone' | 'externalRef'>;
}
