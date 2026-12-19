import type { AccessControl } from '../access/access-control';
import { Scopes } from '../access/rbac';
import type { User } from '../shared/entities';
import { ConflictError, InvalidInputError, NotFoundError } from '../shared/errors';
import type { AuditTrail, Clock } from '../shared/ports';
import type { BallotLedger, SignedCommitment } from './ledger';
import type { ManagedElection } from './manage-results';
import type { ElectionResultsRepository, ResultsElections } from './results-election';

/** Moves an open election to closed and has the ballot box seal itself and sign its final commitment. */
export class ElectionCloser {
  constructor(
    private readonly loader: ResultsElections,
    private readonly elections: ElectionResultsRepository,
    private readonly ledger: BallotLedger,
    private readonly audit: AuditTrail,
    private readonly clock: Clock,
  ) {}

  /** Safe to repeat: a closed election gets its missing final commitment, or the existing one back. */
  async close(electionId: string, actorId: string | null): Promise<SignedCommitment> {
    const found = await this.loader.find(electionId);
    if (!found) {
      throw new NotFoundError('Election not found.');
    }

    const { election } = found;
    if (election.status !== 'open' && election.status !== 'closed' && election.status !== 'published') {
      throw new InvalidInputError('Only an election that is open for voting can be closed.');
    }

    if (election.status === 'open' && (await this.elections.close(election.id, this.clock.now().toISOString()))) {
      await this.audit.record({
        actorId,
        workspaceId: election.workspaceId,
        action: 'election.closed',
        targetType: 'election',
        targetId: election.id,
        payload: { by: actorId ? 'manager' : 'schedule' },
      });
    }

    const outcome = await this.ledger.commit(election.id, true, true);
    if (outcome.status === 'mismatch') {
      await this.elections.recordCloseFailure(election.id, this.clock.now().toISOString());
      await this.audit.record({
        actorId,
        workspaceId: election.workspaceId,
        action: 'results.recount_mismatch',
        targetType: 'election',
        targetId: election.id,
        payload: {},
      });
      throw new ConflictError('The running tallies do not match a recount of the ballots. Nothing was signed.');
    }
    if (outcome.status !== 'signed') {
      throw new ConflictError('The ballot box did not sign a final commitment.');
    }

    const final = outcome.signed;
    if (found.finalSequence === null) {
      await this.elections.recordFinal(election.id, final.commitment.sequence);
      await this.audit.record({
        actorId,
        workspaceId: election.workspaceId,
        action: 'results.final_committed',
        targetType: 'election',
        targetId: election.id,
        payload: {
          sequence: final.commitment.sequence,
          ballot_count: final.commitment.ballotCount,
          ballot_root: final.commitment.ballotRoot,
          receipt_root: final.commitment.receiptRoot,
        },
      });
    }

    return final;
  }
}

/** A manager closes voting before its scheduled time. Repeating it returns the same final commitment. */
export class CloseElection {
  constructor(
    private readonly managed: ManagedElection,
    private readonly closer: ElectionCloser,
    private readonly access: AccessControl,
  ) {}

  async execute(user: User, electionId: string): Promise<SignedCommitment> {
    const found = await this.managed.load(user, electionId);
    await this.access.ensure(user, 'open_close_election', Scopes.forElection(found.election));

    return this.closer.close(found.election.id, user.id);
  }
}
