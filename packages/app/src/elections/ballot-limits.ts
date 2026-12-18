/** Size limits that keep every ballot small enough to load in one query. */
export const BallotLimits = {
  MAX_OFFICES: 50,
  MAX_CANDIDATES_PER_OFFICE: 50,
  MAX_SEATS: 10,
  MAX_TITLE_LENGTH: 120,
  MAX_STATEMENT_LENGTH: 1000,
  get MAX_CANDIDATES() {
    return this.MAX_OFFICES * this.MAX_CANDIDATES_PER_OFFICE;
  },
} as const;
