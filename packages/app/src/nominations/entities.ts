export const WHO_CAN_NOMINATE = ['listed_voters', 'accredited_voters', 'anyone'] as const;
export type WhoCanNominate = (typeof WHO_CAN_NOMINATE)[number];

export const NOMINATION_STATUSES = ['open', 'approved', 'rejected', 'withdrawn'] as const;
export type NominationStatus = (typeof NOMINATION_STATUSES)[number];

export type NominationStage =
  | { stage: 'awaiting_seconders'; missing: number }
  | { stage: 'awaiting_nominee' }
  | { stage: 'ready_for_review' }
  | { stage: 'approved' }
  | { stage: 'rejected' }
  | { stage: 'withdrawn' };

export interface NominationSettings {
  electionId: string;
  who: WhoCanNominate;
  secondersRequired: number;
  perPersonPerOffice: number;
  allowSelf: boolean;
  showPublic: boolean;
  opensAt: string | null;
  closesAt: string | null;
  closedAt: string | null;
  updatedAt: string | null;
}

export interface Nomination {
  id: string;
  electionId: string;
  officeId: string;
  nomineeMemberId: string;
  nominatorEntryId: string | null;
  nominatorName: string;
  reason: string;
  statement: string | null;
  photoKey: string | null;
  nomineeTokenHash: string;
  status: NominationStatus;
  seconds: number;
  acceptedAt: string | null;
  decisionNote: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  candidateId: string | null;
  createdAt: string;
}

/** A nomination with the names organizers and the public pages show. */
export interface NominationView extends Nomination {
  officeTitle: string;
  nomineeName: string;
}

export interface NominationCounts {
  total: number;
  waiting: number;
  ready: number;
  approved: number;
}

export interface NominationOffice {
  id: string;
  electionId: string;
  title: string;
}
