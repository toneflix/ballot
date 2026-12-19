import type {
  BallotLedger,
  CommitOutcome,
  LedgerSnapshot,
  Page,
  PageRequest,
  PublishedBallot,
  ReceiptProof,
  ResultsFeed,
  SignedCommitment,
} from '@ballot/app';
import type { BallotBox } from '../ballot-box/ballot-box';
import type { ResultsDesk } from './results-desk';

/** What the API needs from the ballot box Durable Object for results. */
export interface ResultsHost {
  results(): ResultsDesk;
  fetch(request: Request): Promise<Response>;
}

/** Reaches each election's ballot box, named by election id, over RPC. */
export class DurableBallotLedger implements BallotLedger, ResultsFeed {
  constructor(private readonly namespace: DurableObjectNamespace<BallotBox>) {}

  snapshot(electionId: string): Promise<LedgerSnapshot> {
    return this.desk(electionId).snapshot();
  }

  commit(electionId: string, final: boolean, includeTallies: boolean): Promise<CommitOutcome> {
    return this.desk(electionId).commit(electionId, final, includeTallies);
  }

  commitments(electionId: string, page: PageRequest): Promise<Page<SignedCommitment>> {
    return this.desk(electionId).commitments(page);
  }

  ballots(electionId: string, page: PageRequest): Promise<Page<PublishedBallot>> {
    return this.desk(electionId).ballots(page);
  }

  receipts(electionId: string, page: PageRequest): Promise<Page<string>> {
    return this.desk(electionId).receipts(page);
  }

  proveReceipt(electionId: string, receiptHash: string): Promise<ReceiptProof | null> {
    return this.desk(electionId).proveReceipt(receiptHash);
  }

  /** Hands a WebSocket upgrade to the ballot box, which keeps the viewer while it hibernates. */
  watch(electionId: string, showTallies: boolean): Promise<Response> {
    const url = `https://ballot-box/results/live?tallies=${showTallies ? '1' : '0'}`;

    return this.host(electionId).fetch(new Request(url, { headers: { Upgrade: 'websocket' } }));
  }

  private host(electionId: string): ResultsHost {
    return this.namespace.get(this.namespace.idFromName(electionId)) as unknown as ResultsHost;
  }

  private desk(electionId: string) {
    return this.host(electionId).results() as unknown as {
      [K in keyof ResultsDesk]: ResultsDesk[K] extends (...args: infer A) => infer R
        ? (...args: A) => Promise<Awaited<R>>
        : never;
    };
  }
}
