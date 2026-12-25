import type { ElectionStatus } from '../shared/entities';
import type { Candidate, ElectionRules, Office } from './entities';

export interface OfficeRepository {
  findById(id: string): Promise<Office | null>;
  /** Offices in ballot order. Elections hold at most `limit` offices, so this is never cut short. */
  listForElection(electionId: string, limit: number): Promise<Office[]>;
  countForElection(electionId: string): Promise<number>;
  /** Titles of offices nobody stands for, in ballot order, up to `limit`. */
  titlesWithoutCandidates(electionId: string, limit: number): Promise<string[]>;
  create(office: Office): Promise<void>;
  update(office: Office): Promise<void>;
  /** Removes the office and its candidates. */
  delete(id: string): Promise<void>;
}

export interface CandidateRepository {
  findById(id: string): Promise<Candidate | null>;
  /** Candidates of every office in the election, in ballot order, up to `limit`. */
  listForElection(electionId: string, limit: number): Promise<Candidate[]>;
  countForElection(electionId: string): Promise<number>;
  countForOffice(officeId: string): Promise<number>;
  create(candidate: Candidate): Promise<void>;
  update(candidate: Candidate): Promise<void>;
  delete(id: string): Promise<void>;
  /** True when the member already stands for this office. */
  standsFor(officeId: string, memberId: string): Promise<boolean>;
  /** The member's candidacy for this office, if they stand for it. */
  findForMember(officeId: string, memberId: string): Promise<Candidate | null>;
  /** True when a candidate in the election is a member with this email. */
  isCandidateByEmail(electionId: string, email: string): Promise<boolean>;
}

/** The domain core's rules for what each election status allows. */
export interface ElectionRulebook {
  rules(status: ElectionStatus): ElectionRules;
}
