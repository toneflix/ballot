import { NotFoundError } from '../shared/errors';
import type { Page, PageRequest } from '../shared/pagination';
import type { BallotLedger, PublishedBallot, ReceiptProof, ResultsCrypto, SignedCommitment } from './ledger';
import { PublicElection } from './public-election';

/** Every signed commitment, oldest first. */
export class ListCommitments {
  constructor(
    private readonly publicElection: PublicElection,
    private readonly ledger: BallotLedger,
  ) {}

  async execute(electionId: string, page: PageRequest): Promise<Page<SignedCommitment>> {
    const found = await this.publicElection.load(electionId);

    return this.ledger.commitments(found.election.id, page);
  }
}

/** The anonymous ballot log, published once the final commitment is signed. */
export class ListPublishedBallots {
  constructor(
    private readonly publicElection: PublicElection,
    private readonly ledger: BallotLedger,
  ) {}

  async execute(electionId: string, page: PageRequest): Promise<Page<PublishedBallot>> {
    const found = await this.publicElection.load(electionId);
    if (!PublicElection.logPublished(found)) {
      throw new NotFoundError('The ballot log is published when voting closes.');
    }

    return this.ledger.ballots(found.election.id, page);
  }
}

/** The receipt hashes, sorted and unlinked from ballots, published with the ballot log. */
export class ListPublishedReceipts {
  constructor(
    private readonly publicElection: PublicElection,
    private readonly ledger: BallotLedger,
  ) {}

  async execute(electionId: string, page: PageRequest): Promise<Page<string>> {
    const found = await this.publicElection.load(electionId);
    if (!PublicElection.logPublished(found)) {
      throw new NotFoundError('Receipts are published when voting closes.');
    }

    return this.ledger.receipts(found.election.id, page);
  }
}

export type ReceiptCheck =
  | { status: 'pending' }
  | { status: 'malformed' }
  | { status: 'not_found' }
  | { status: 'included'; proof: ReceiptProof };

/** Tells a voter whether their receipt is in the final receipt set, with a proof anyone can recheck. */
export class CheckReceipt {
  constructor(
    private readonly publicElection: PublicElection,
    private readonly ledger: BallotLedger,
    private readonly crypto: ResultsCrypto,
  ) {}

  async execute(electionId: string, code: string): Promise<ReceiptCheck> {
    const found = await this.publicElection.load(electionId);
    if (!PublicElection.logPublished(found)) {
      return { status: 'pending' };
    }

    const receiptHash = this.crypto.receiptHash(code);
    if (!receiptHash) {
      return { status: 'malformed' };
    }

    const proof = await this.ledger.proveReceipt(found.election.id, receiptHash);

    return proof ? { status: 'included', proof } : { status: 'not_found' };
  }
}
