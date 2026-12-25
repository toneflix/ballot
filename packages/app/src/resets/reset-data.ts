import type { User } from '../shared/entities';
import { InvalidInputError, NotFoundError } from '../shared/errors';
import type { AuditTrail, ElectionRepository } from '../shared/ports';
import type { GetWorkspace } from '../workspaces/get-workspace';
import type { ResetStore, StorageCleaner } from './ports';
import type { ResetPolicy } from './reset-policy';

/** Returns an election, a workspace or the whole system to a clean state. Each needs its name typed back. */
export class ResetData {
  static readonly SYSTEM_CONFIRMATION = 'reset everything';
  /** Storage items deleted during the request; the scheduled clean-up takes the rest. */
  private static readonly DRAIN_LIMIT = 50;

  constructor(
    private readonly policy: ResetPolicy,
    private readonly elections: ElectionRepository,
    private readonly getWorkspace: GetWorkspace,
    private readonly store: ResetStore,
    private readonly cleaner: StorageCleaner,
    private readonly audit: AuditTrail,
  ) {}

  async availability(user: User): Promise<{ enabled: boolean; allowed: boolean }> {
    return { enabled: this.policy.enabled, allowed: await this.policy.allows(user) };
  }

  async election(user: User, electionId: string, confirmation: string): Promise<void> {
    await this.policy.ensure(user);

    const election = await this.elections.findById(electionId);
    if (!election) {
      throw new NotFoundError('Election not found.');
    }
    this.confirm(confirmation, election.title);

    await this.audit.record({
      actorId: user.id,
      workspaceId: election.workspaceId,
      action: 'election.reset',
      targetType: 'election',
      targetId: election.id,
      payload: { title: election.title, from: election.status },
    });
    await this.store.clearElection(election.id);
    await this.cleaner.emptyBallotBox(election.id);
    await this.cleaner.drain(ResetData.DRAIN_LIMIT);
  }

  async workspace(user: User, workspaceIdOrSlug: string, confirmation: string): Promise<void> {
    await this.policy.ensure(user);

    const { workspace } = await this.getWorkspace.execute(user, workspaceIdOrSlug);
    this.confirm(confirmation, workspace.name);

    await this.audit.record({
      actorId: user.id,
      workspaceId: workspace.id,
      action: 'workspace.reset',
      targetType: 'workspace',
      targetId: workspace.id,
      payload: { name: workspace.name },
    });
    await this.store.clearWorkspace(workspace.id);
    await this.cleaner.drain(ResetData.DRAIN_LIMIT);
  }

  /** The audit log starts over too, with this reset as its first event. */
  async system(user: User, confirmation: string): Promise<void> {
    await this.policy.ensure(user);
    this.confirm(confirmation, ResetData.SYSTEM_CONFIRMATION);

    await this.store.clearSystem();
    await this.audit.record({
      actorId: user.id,
      action: 'system.reset',
      targetType: 'system',
      targetId: null,
      payload: {},
    });
    await this.cleaner.drain(ResetData.DRAIN_LIMIT);
  }

  private confirm(typed: string, expected: string): void {
    if (typed.trim() !== expected) {
      throw new InvalidInputError(`Type “${expected}” to confirm.`);
    }
  }
}
