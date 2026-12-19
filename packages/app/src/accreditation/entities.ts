export const ACCREDITATION_METHODS = ['email_code', 'sms_code', 'id_review'] as const;
export type AccreditationMethod = (typeof ACCREDITATION_METHODS)[number];

export const CODE_CHANNELS = ['email', 'sms'] as const;
export type CodeChannel = (typeof CODE_CHANNELS)[number];

export const PASS_PURPOSES = ['vote', 'nominate'] as const;
export type PassPurpose = (typeof PASS_PURPOSES)[number];

export const IDENTITY_CHECKS = ['none', 'member_number'] as const;
export type IdentityCheck = (typeof IDENTITY_CHECKS)[number];

export const ID_REVIEW_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type IdReviewStatus = (typeof ID_REVIEW_STATUSES)[number];

export interface AccreditationPolicy {
  electionId: string;
  methods: AccreditationMethod[];
  fallback: boolean;
  identityCheck: IdentityCheck;
  startsAt: string | null;
  endsAt: string | null;
  updatedAt: string | null;
}

/** A voter list entry with the registry details accreditation needs. */
export interface ListedVoter {
  entryId: string;
  electionId: string;
  memberId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  externalRef: string | null;
}

/**
 * A one-time code request. Requests for contacts on nobody's entry are stored too, with no entry and
 * a code that never matches, so they behave like real ones.
 */
export interface OtpChallenge {
  id: string;
  electionId: string;
  entryId: string | null;
  contactHash: string;
  purpose: PassPurpose;
  channel: CodeChannel;
  sentTo: string;
  codeHash: string;
  attempts: number;
  expiresAt: string;
  verifiedAt: string | null;
  createdAt: string;
}

/** Short-lived proof that a listed voter confirmed who they are, for voting or nominating. */
export interface VoterPass {
  id: string;
  electionId: string;
  entryId: string;
  purpose: PassPurpose;
  tokenHash: string;
  expiresAt: string;
  createdAt: string;
}

export interface Accreditation {
  id: string;
  electionId: string;
  entryId: string;
  method: AccreditationMethod;
  verifiedAt: string;
  reviewedBy: string | null;
}

export interface IdReview {
  id: string;
  electionId: string;
  entryId: string | null;
  fullName: string;
  memberRef: string | null;
  contact: string | null;
  photoKey: string;
  tokenHash: string;
  status: IdReviewStatus;
  claimedAt: string | null;
  note: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

/** An ID review with the voter list entry it matched, as umpires see it. */
export interface IdReviewView extends IdReview {
  matchedName: string | null;
  matchedRef: string | null;
  matchedHasEmail: boolean;
  matchedHasPhone: boolean;
}

/** A voter list entry on the umpire's roster. `votedOn` comes from the ballot box. */
export interface RosterEntry {
  id: string;
  fullName: string;
  externalRef: string | null;
  accreditationMethod: AccreditationMethod | null;
  votedOn: string | null;
}

export type CodeRoute = { kind: 'code'; channel: CodeChannel; alternatives: CodeChannel[] } | { kind: 'id_review' };

export interface CodeRules {
  digits: number;
  ttl_minutes: number;
  max_attempts: number;
  max_sends_per_hour: number;
}

export interface StoredFile {
  body: ReadableStream;
  contentType: string;
}

export interface UploadedFile {
  body: ArrayBuffer;
  contentType: string;
}
