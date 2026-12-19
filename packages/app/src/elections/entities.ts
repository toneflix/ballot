export interface Office {
  id: string;
  electionId: string;
  title: string;
  seats: number;
  allowAbstain: boolean;
  position: number;
  createdAt: string;
}

export interface Candidate {
  id: string;
  electionId: string;
  officeId: string;
  memberId: string | null;
  name: string;
  photoKey: string | null;
  statement: string | null;
  position: number;
  createdAt: string;
}

export interface OfficeWithCandidates extends Office {
  candidates: Candidate[];
}

/** What an election's status allows. Decided by the domain core. */
export interface ElectionRules {
  ballot_editable: boolean;
  voter_list_editable: boolean;
}
