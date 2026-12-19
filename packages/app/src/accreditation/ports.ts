import type { Page, PageRequest } from '../shared/pagination';
import type {
  Accreditation,
  AccreditationMethod,
  AccreditationPolicy,
  CodeRoute,
  CodeRules,
  IdReview,
  IdReviewStatus,
  IdReviewView,
  ListedVoter,
  OtpChallenge,
  RosterEntry,
  StoredFile,
  UploadedFile,
  VoterPass,
} from './entities';

export interface VoterListReader {
  /** Listed entries whose member holds the email or phone. At most `limit` rows. */
  findByContact(electionId: string, contact: { email?: string; phone?: string }, limit: number): Promise<ListedVoter[]>;
  findByMemberRef(electionId: string, memberRef: string): Promise<ListedVoter | null>;
  findByEntry(entryId: string): Promise<ListedVoter | null>;
  findByMember(electionId: string, memberId: string): Promise<ListedVoter | null>;
  /** Listed entries whose name contains `query`, for nominee search. */
  searchByName(electionId: string, query: string, limit: number): Promise<ListedVoter[]>;
  countListed(electionId: string): Promise<number>;
  /** Listed entries with their accreditation, optionally filtered by name. `votedOn` is left null. */
  roster(electionId: string, query: string | undefined, page: PageRequest): Promise<Page<RosterEntry>>;
}

export interface AccreditationPolicyRepository {
  find(electionId: string): Promise<AccreditationPolicy | null>;
  save(policy: AccreditationPolicy, updatedBy: string): Promise<void>;
}

export interface OtpChallengeRepository {
  create(challenge: OtpChallenge): Promise<void>;
  findById(id: string): Promise<OtpChallenge | null>;
  /** Counts one attempt if the challenge is unverified and under `maxAttempts`. Returns false otherwise. */
  recordAttempt(id: string, maxAttempts: number): Promise<boolean>;
  /** Marks the challenge verified if no other request did first. */
  markVerified(id: string, at: string): Promise<boolean>;
  /** Codes sent since `since` to the typed contact or to the voter list entry. */
  countSentSince(contactHash: string, entryId: string | null, since: string): Promise<number>;
  deleteExpired(before: string, limit: number): Promise<number>;
}

export interface VoterPassRepository {
  create(pass: VoterPass): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<VoterPass | null>;
  delete(id: string): Promise<void>;
  deleteExpired(before: string, limit: number): Promise<number>;
}

export interface AccreditationRepository {
  /** Records the accreditation unless the entry already has one. */
  record(accreditation: Accreditation): Promise<void>;
  findByEntry(entryId: string): Promise<Accreditation | null>;
  countForElection(electionId: string): Promise<number>;
}

export interface IdReviewRepository {
  create(review: IdReview): Promise<void>;
  findById(id: string): Promise<IdReview | null>;
  findByTokenHash(tokenHash: string): Promise<IdReview | null>;
  findPendingForEntry(entryId: string): Promise<IdReview | null>;
  /** Marks an approved review claimed. Returns false when it was claimed before. */
  claim(id: string, at: string): Promise<boolean>;
  list(electionId: string, status: IdReviewStatus, page: PageRequest): Promise<Page<IdReviewView>>;
  /** Settles a pending review. Returns false when it was already settled. */
  decide(
    id: string,
    decision: { status: 'approved' | 'rejected'; note: string | null; reviewedBy: string; reviewedAt: string },
  ): Promise<boolean>;
  countPending(electionId: string): Promise<number>;
}

export interface FileStore {
  put(key: string, file: UploadedFile): Promise<void>;
  get(key: string): Promise<StoredFile | null>;
}

/** Bot protection on public entry screens. */
export interface HumanCheck {
  verify(token: string | undefined, ip: string | null): Promise<boolean>;
}

/** The domain rules for verifying voters. */
export interface AccreditationRules {
  route(
    policy: Pick<AccreditationPolicy, 'methods' | 'fallback'>,
    held: { email: boolean; phone: boolean },
  ): { ok: CodeRoute } | { error: string };
  codeRules(): CodeRules;
}

export type { AccreditationMethod };
