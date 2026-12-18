import type { Branding } from '../branding/branding';
import type { GetBranding } from '../branding/branding-use-cases';
import type { BallotLedger, ResultsCrypto } from './ledger';
import type { PublicElection } from './public-election';
import type { ElectionResultsRepository, ResultsElection, VoterListCounter } from './results-election';

export interface ElectionOverview {
  found: ResultsElection;
  publicKey: string;
  eligible: number | null;
  ballotCount: number;
  signatureCount: number;
  branding: Branding;
}

/** What anyone may know about an election: its dates, status, turnout and signing key. */
export class GetElectionOverview {
  constructor(
    private readonly publicElection: PublicElection,
    private readonly elections: ElectionResultsRepository,
    private readonly ledger: BallotLedger,
    private readonly voters: VoterListCounter,
    private readonly crypto: ResultsCrypto,
    private readonly branding: GetBranding,
  ) {}

  async execute(electionId: string): Promise<ElectionOverview> {
    const found = await this.publicElection.load(electionId);
    const started = found.election.status !== 'nomination' && found.election.status !== 'accreditation';

    const [eligible, snapshot, signatures, branding] = await Promise.all([
      this.voters.countEligible(found.election.id),
      started ? this.ledger.snapshot(found.election.id) : null,
      this.elections.countSignatures(found.election.id),
      this.branding.of(found.workspace),
    ]);

    return {
      found,
      publicKey: this.crypto.publicKey(found.election.id),
      eligible,
      ballotCount: snapshot?.ballotCount ?? 0,
      signatureCount: signatures,
      branding,
    };
  }
}
