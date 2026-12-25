import type { AccessControl } from '../access/access-control';
import { Scopes } from '../access/rbac';
import type { User } from '../shared/entities';
import { InvalidInputError } from '../shared/errors';
import type { AuditTrail, Clock } from '../shared/ports';
import type { BallotLedger, ResultsCrypto } from './ledger';
import type { ManagedElection } from './manage-results';
import type { ElectionResultsRepository, ResultsElections } from './results-election';

export interface SignedResult {
  signatureCount: number;
  published: boolean;
}

/**
 * An umpire signs off the final commitment after checking its signature. Once enough umpires have
 * signed, the result is published as official.
 */
export class SignResult {
  constructor(
    private readonly managed: ManagedElection,
    private readonly loader: ResultsElections,
    private readonly elections: ElectionResultsRepository,
    private readonly ledger: BallotLedger,
    private readonly crypto: ResultsCrypto,
    private readonly access: AccessControl,
    private readonly audit: AuditTrail,
    private readonly clock: Clock,
    private readonly requiredSignatures: number,
  ) {}

  async execute(user: User, electionId: string, ballotRoot: string): Promise<SignedResult> {
    const found = await this.managed.load(user, electionId);
    await this.access.ensure(user, 'sign_result', Scopes.forElection(found.election));

    const { election } = found;
    if ((election.status !== 'closed' && election.status !== 'published') || found.finalSequence === null) {
      throw new InvalidInputError('The result can be signed once voting has closed and the final result is in.');
    }

    const { latest } = await this.ledger.snapshot(election.id);
    if (!latest?.commitment.isFinal || !this.crypto.verify(latest, this.crypto.publicKey(election.id))) {
      throw new InvalidInputError(
        "Something is wrong with the final result. Don't sign it, and tell the system admin.",
      );
    }
    if (latest.commitment.ballotRoot !== ballotRoot) {
      throw new InvalidInputError('The final result changed since you reviewed it. Reload and check it again.');
    }

    const now = this.clock.now().toISOString();
    const added = await this.elections.addSignature(election.id, {
      userId: user.id,
      userName: user.name,
      sequence: latest.commitment.sequence,
      ballotRoot,
      signedAt: now,
    });
    if (added) {
      await this.audit.record({
        actorId: user.id,
        workspaceId: election.workspaceId,
        action: 'results.signed',
        targetType: 'election',
        targetId: election.id,
        payload: { sequence: latest.commitment.sequence, ballot_root: ballotRoot },
      });
    }

    const signatureCount = await this.elections.countSignatures(election.id);
    const justPublished = signatureCount >= this.requiredSignatures && (await this.elections.publish(election.id, now));
    if (justPublished) {
      await this.audit.record({
        actorId: user.id,
        workspaceId: election.workspaceId,
        action: 'results.published',
        targetType: 'election',
        targetId: election.id,
        payload: { signatures: signatureCount },
      });
    }

    const current = justPublished ? null : await this.loader.find(election.id);

    return { signatureCount, published: justPublished || current?.election.status === 'published' };
  }
}
