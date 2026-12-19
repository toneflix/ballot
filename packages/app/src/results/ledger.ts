import type { Page, PageRequest } from '../shared/pagination';

/** Votes for one candidate, or abstentions when `candidateId` is null. */
export interface TallyRow {
  officeId: string;
  candidateId: string | null;
  count: number;
}

/** The offices and candidates frozen into the ballot box when voting starts. */
export interface BallotDefinition {
  offices: Array<{
    id: string;
    title: string;
    seats: number;
    allowAbstain: boolean;
    position: number;
    candidates: Array<{ id: string; name: string; photoKey: string | null }>;
  }>;
}

export interface Commitment {
  electionId: string;
  sequence: number;
  ballotCount: number;
  ballotRoot: string | null;
  receiptRoot: string | null;
  tallies: TallyRow[];
  isFinal: boolean;
  publishedAt: string;
}

export interface SignedCommitment {
  commitment: Commitment;
  signature: string;
}

export interface PublishedBallot {
  id: string;
  choices: Array<{ officeId: string; candidateId: string | null }>;
  leafHash: string;
}

export interface LedgerSnapshot {
  ballotCount: number;
  tallies: TallyRow[];
  definition: BallotDefinition | null;
  latest: SignedCommitment | null;
  closed: boolean;
}

export interface ReceiptProof {
  receiptHash: string;
  index: number;
  treeSize: number;
  path: string[];
  /** The final commitment the proof is against. */
  sequence: number;
  receiptRoot: string;
}

export type CommitOutcome =
  | { status: 'signed'; signed: SignedCommitment }
  | { status: 'skipped' }
  /** The running tallies disagree with a recount of the ballots; nothing was signed. */
  | { status: 'mismatch' };

/** The results side of one election's ballot box. */
export interface BallotLedger {
  snapshot(electionId: string): Promise<LedgerSnapshot>;
  /**
   * Signs a new commitment. Interim ones are skipped when no ballot arrived since the last, and carry the
   * tallies only when `includeTallies`. The final one seals the box first, so no ballot lands after it.
   */
  commit(electionId: string, final: boolean, includeTallies: boolean): Promise<CommitOutcome>;
  commitments(electionId: string, page: PageRequest): Promise<Page<SignedCommitment>>;
  ballots(electionId: string, page: PageRequest): Promise<Page<PublishedBallot>>;
  receipts(electionId: string, page: PageRequest): Promise<Page<string>>;
  /** Proof against the final commitment's receipt root, or null when there is none or the receipt is unknown. */
  proveReceipt(electionId: string, receiptHash: string): Promise<ReceiptProof | null>;
}

/** Live turnout and tallies pushed to a viewer. The response is a WebSocket upgrade. */
export interface ResultsFeed {
  watch(electionId: string, showTallies: boolean): Promise<Response>;
}

/** Signs and checks commitments with the election's derived key, and hashes receipts. */
export interface ResultsCrypto {
  publicKey(electionId: string): string;
  verify(signed: SignedCommitment, publicKey: string): boolean;
  /** Null when the typed code is not a well-formed receipt. */
  receiptHash(code: string): string | null;
}
