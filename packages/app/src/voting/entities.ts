/** A candidate as the ballot shows them. */
export interface BallotCandidate {
  id: string;
  name: string;
  photo_key: string | null;
}

/** An office on the ballot, with its candidates in ballot order. */
export interface BallotOffice {
  id: string;
  title: string;
  seats: number;
  allow_abstain: boolean;
  position: number;
  candidates: BallotCandidate[];
}

/**
 * The offices and candidates a ballot is cast against. Kept snake_case because the ballot box stores it
 * as JSON and the results pages read it back.
 */
export interface BallotSheet {
  offices: BallotOffice[];
}

/** A voter's pick for one office. A null candidate is an abstention. */
export interface BallotChoice {
  office_id: string;
  candidate_id: string | null;
}

export interface CastReceipt {
  receipt: string;
}
