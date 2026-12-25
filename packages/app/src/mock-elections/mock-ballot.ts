import type { BallotChoice, BallotOffice, BallotSheet } from '../voting/entities';

/** Offices and candidates for a mock election that copies no other. */
export const SAMPLE_BALLOT = [
  { title: 'President', candidates: ['Candidate A', 'Candidate B', 'Candidate C'] },
  { title: 'Vice President', candidates: ['Candidate D', 'Candidate E'] },
  { title: 'General Secretary', candidates: ['Candidate F', 'Candidate G'] },
  { title: 'Treasurer', candidates: ['Candidate H', 'Candidate I'] },
];

/** Fills in ballots at random, favouring candidates listed first so results show a clear order. */
export class RandomVoter {
  private static readonly ABSTAIN_RATE = 0.05;

  constructor(private readonly random: () => number = Math.random) {}

  fill(sheet: BallotSheet): BallotChoice[] {
    return sheet.offices.map((office) => ({ office_id: office.id, candidate_id: this.pick(office) }));
  }

  private pick(office: BallotOffice): string | null {
    if (office.allow_abstain && this.random() < RandomVoter.ABSTAIN_RATE) {
      return null;
    }

    const weights = office.candidates.map((_, index) => 1 / (index + 2));
    let roll = this.random() * weights.reduce((sum, weight) => sum + weight, 0);
    const picked = office.candidates.find((_, index) => {
      roll -= weights[index] ?? 0;

      return roll < 0;
    });

    return (picked ?? office.candidates.at(-1))?.id ?? null;
  }
}
