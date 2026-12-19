import type { Election, Workspace } from '../shared/entities';
import type { Page, PageRequest } from '../shared/pagination';
import type { ElectionRepository, WorkspaceRepository } from '../shared/ports';

export const RESULTS_VISIBILITIES = ['live', 'after_close'] as const;

export type ResultsVisibility = (typeof RESULTS_VISIBILITIES)[number];

/** The fields the results track keeps on each election. */
export interface ResultsState {
  resultsVisibility: ResultsVisibility;
  closedAt: string | null;
  publishedAt: string | null;
  finalSequence: number | null;
}

/** An election with its workspace and results fields. */
export interface ResultsElection extends ResultsState {
  election: Election;
  workspace: Workspace;
}

export interface ResultSignature {
  userId: string;
  userName: string;
  sequence: number;
  ballotRoot: string;
  signedAt: string;
}

/** Status moves into closed and published, and the results settings stored with each election. */
export interface ElectionResultsRepository {
  state(electionId: string): Promise<ResultsState | null>;
  /** Moves an open election to closed. False when it was not open. */
  close(electionId: string, closedAt: string): Promise<boolean>;
  recordFinal(electionId: string, sequence: number): Promise<void>;
  /** Notes a final commitment that could not be signed, so the timer retries it later rather than every run. */
  recordCloseFailure(electionId: string, failedAt: string): Promise<void>;
  /** Moves a closed election with a final commitment to published. False when it was not ready. */
  publish(electionId: string, publishedAt: string): Promise<boolean>;
  /**
   * Open elections whose close time has passed, plus closed ones still missing a final commitment whose
   * last failure was before `retryBefore`.
   */
  dueForClosing(now: string, retryBefore: string, limit: number): Promise<string[]>;
  /** Open elections, for interim commitments, after `cursor` in id order. */
  openElections(cursor: string | null, limit: number): Promise<Array<{ id: string; visibility: ResultsVisibility }>>;
  /** False when voting already started, which fixes the setting. */
  setVisibility(electionId: string, visibility: ResultsVisibility): Promise<boolean>;
  addSignature(electionId: string, signature: ResultSignature): Promise<boolean>;
  /** Signatures in user id order. */
  signatures(electionId: string, page: PageRequest): Promise<Page<ResultSignature>>;
  countSignatures(electionId: string): Promise<number>;
}

export interface VoterListCounter {
  /** Voters who may vote in the election, or null when the voter list is not available. */
  countEligible(electionId: string): Promise<number | null>;
}

/** Loads an election together with its workspace and results fields. */
export class ResultsElections {
  constructor(
    private readonly elections: ElectionRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly results: ElectionResultsRepository,
  ) {}

  async find(electionId: string): Promise<ResultsElection | null> {
    const [election, state] = await Promise.all([this.elections.findById(electionId), this.results.state(electionId)]);
    if (!election || !state) {
      return null;
    }

    const workspace = await this.workspaces.findById(election.workspaceId);

    return workspace ? { election, workspace, ...state } : null;
  }
}
