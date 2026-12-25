import type { ElectionStatus } from '../shared/entities';
import type { MockElectionPlan, MockStage } from './entities';

export interface MockElectionRepository {
  create(plan: MockElectionPlan): Promise<void>;
  /** Moves a mock election between statuses. False when it is no longer in `from`. */
  moveStage(electionId: string, from: ElectionStatus, to: MockStage): Promise<boolean>;
  /** Voter list entries of simulated voters who have not been accredited yet. */
  nextSimulated(electionId: string, limit: number): Promise<string[]>;
  countSimulated(electionId: string): Promise<number>;
  /** Marks simulated voters accredited. Entries already accredited are left alone. */
  accredit(electionId: string, entries: Array<{ id: string; entryId: string }>, now: string): Promise<void>;
  /** Removes a mock election with its voters, roles and activity, and queues its storage for clean-up. */
  delete(electionId: string): Promise<void>;
}
