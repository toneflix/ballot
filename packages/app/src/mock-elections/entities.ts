import type { Candidate, Office } from '../elections/entities';
import type { Election } from '../shared/entities';

/** Stages a mock election can be moved to by hand, in order. Closing and signing work as in any election. */
export const MOCK_STAGES = ['nomination', 'accreditation', 'open'] as const;

export type MockStage = (typeof MOCK_STAGES)[number];

/** A voter on a mock election's list. Simulated voters have no email and only vote through the simulator. */
export interface MockVoter {
  memberId: string;
  entryId: string;
  fullName: string;
  email: string | null;
  simulated: boolean;
}

/** Everything a new mock election is made of. */
export interface MockElectionPlan {
  election: Election;
  offices: Office[];
  candidates: Candidate[];
  voters: MockVoter[];
  /** Made umpire of the mock election, so one person can walk through every screen. */
  umpire: { userId: string; assignmentId: string };
}
