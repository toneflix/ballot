import type { Page, PageRequest } from '../shared/pagination';
import type {
  Nomination,
  NominationCounts,
  NominationOffice,
  NominationSettings,
  NominationStage,
  NominationStatus,
  NominationView,
} from './entities';

export interface NominationSettingsRepository {
  find(electionId: string): Promise<NominationSettings | null>;
  save(settings: NominationSettings, updatedBy: string): Promise<void>;
  markClosed(electionId: string, at: string): Promise<void>;
}

export interface NominationRepository {
  /** Inserts the nomination. Returns false when the nominee already has a live nomination for the office. */
  create(nomination: Nomination): Promise<boolean>;
  findById(id: string): Promise<NominationView | null>;
  findByNomineeTokenHash(tokenHash: string): Promise<NominationView | null>;
  countByNominator(officeId: string, nominatorEntryId: string): Promise<number>;
  list(electionId: string, officeId: string | undefined, page: PageRequest): Promise<Page<NominationView>>;
  counts(electionId: string, secondersRequired: number): Promise<NominationCounts>;
  hasSeconded(nominationId: string, entryId: string): Promise<boolean>;
  /** Records the second and bumps the count. Returns false when the entry already seconded. */
  addSecond(nominationId: string, entryId: string, at: string): Promise<boolean>;
  respond(
    id: string,
    answer: { acceptedAt: string | null; statement: string | null; withdraw: boolean },
  ): Promise<void>;
  setPhoto(id: string, photoKey: string): Promise<void>;
  /** Moves an open nomination to its decision. Returns false when it was no longer open. */
  decide(
    id: string,
    decision: {
      status: Extract<NominationStatus, 'approved' | 'rejected'>;
      note: string | null;
      by: string;
      at: string;
    },
  ): Promise<boolean>;
  /** Approved nominations that have not become candidates yet, oldest first. */
  approvedWithoutCandidate(electionId: string, limit: number): Promise<NominationView[]>;
  linkCandidate(id: string, candidateId: string): Promise<void>;
}

export interface OfficeReader {
  findById(id: string): Promise<NominationOffice | null>;
  listForElection(electionId: string, limit: number): Promise<NominationOffice[]>;
}

/** Adds an approved nominee to the ballot, or returns their existing candidate id on that office. */
export interface CandidateWriter {
  add(candidate: {
    electionId: string;
    officeId: string;
    memberId: string;
    name: string;
    photoKey: string | null;
    statement: string | null;
  }): Promise<string>;
}

type Facts = { status: NominationStatus; seconds: number; accepted: boolean };
type Rules = Pick<NominationSettings, 'who' | 'secondersRequired' | 'perPersonPerOffice' | 'allowSelf'>;
type Checked = { ok: null } | { error: string };

/** The domain rules for nominations. */
export interface NominationRules {
  validate(rules: Rules): Checked;
  checkNew(rules: Rules, nominatorIsNominee: boolean, madeForOffice: number): Checked;
  checkSecond(
    rules: Rules,
    facts: Facts,
    attempt: { isNominator: boolean; isNominee: boolean; alreadySeconded: boolean },
  ): Checked;
  checkDecision(rules: Rules, facts: Facts, approve: boolean): Checked;
  stage(rules: Rules, facts: Facts): NominationStage;
}
