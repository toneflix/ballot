import type { Commitment, TallyRow } from './ledger';

/** The snake_case form of a commitment: what the domain core signs and what the API publishes. */
export class CommitmentWire {
  static tally(row: TallyRow) {
    return { office_id: row.officeId, candidate_id: row.candidateId, count: row.count };
  }

  static toDomain(commitment: Commitment) {
    return {
      election_id: commitment.electionId,
      sequence: commitment.sequence,
      ballot_count: commitment.ballotCount,
      ballot_root: commitment.ballotRoot,
      receipt_root: commitment.receiptRoot,
      tallies: commitment.tallies.map(CommitmentWire.tally),
      is_final: commitment.isFinal,
      published_at: commitment.publishedAt,
    };
  }
}
