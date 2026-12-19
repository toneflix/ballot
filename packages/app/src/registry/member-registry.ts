import type { AccessControl } from '../access/access-control';
import { Scopes } from '../access/rbac';
import type { User, Workspace } from '../shared/entities';
import { ConflictError, InvalidInputError, NotFoundError } from '../shared/errors';
import type { Page, PageRequest } from '../shared/pagination';
import type { AuditTrail, Clock, IdGenerator } from '../shared/ports';
import type { GetWorkspace } from '../workspaces/get-workspace';
import type { Member, MemberInput, MemberRecord, RegistrySummary } from './entities';
import { RowClassifier } from './import/row-classifier';
import type { MemberNormalizer, MemberRepository } from './ports';

/** The workspace's registry of members: listing, counts, and manual entry with the same checks as imports. */
export class MemberRegistry {
  constructor(
    private readonly getWorkspace: GetWorkspace,
    private readonly members: MemberRepository,
    private readonly normalizer: MemberNormalizer,
    private readonly access: AccessControl,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async list(user: User, workspaceIdOrSlug: string, page: PageRequest, search?: string): Promise<Page<Member>> {
    const workspace = await this.managed(user, workspaceIdOrSlug);

    return this.members.list(workspace.id, page, search?.trim() || undefined);
  }

  async summary(user: User, workspaceIdOrSlug: string): Promise<RegistrySummary> {
    const workspace = await this.managed(user, workspaceIdOrSlug);

    return this.members.summary(workspace.id);
  }

  async add(user: User, workspaceIdOrSlug: string, input: MemberInput): Promise<Member> {
    const workspace = await this.managed(user, workspaceIdOrSlug);
    const record = await this.checked(workspace, input, null);
    const now = this.clock.now().toISOString();
    const member: Member = {
      id: this.ids.next(),
      workspaceId: workspace.id,
      ...this.fields(record),
      sample: false,
      createdAt: now,
      updatedAt: null,
    };

    await this.members.create(member);
    await this.record(user, 'member.added', member);

    return member;
  }

  async update(user: User, memberId: string, input: MemberInput): Promise<Member> {
    const existing = await this.members.findById(memberId);
    if (!existing) {
      throw new NotFoundError('Member not found.');
    }

    const workspace = await this.managed(user, existing.workspaceId);
    const record = await this.checked(workspace, input, existing.id);
    const member: Member = { ...existing, ...this.fields(record), updatedAt: this.clock.now().toISOString() };

    await this.members.update(member);
    await this.record(user, 'member.updated', member);

    return member;
  }

  private async managed(user: User, workspaceIdOrSlug: string): Promise<Workspace> {
    const { workspace } = await this.getWorkspace.execute(user, workspaceIdOrSlug);
    await this.access.ensure(user, 'manage_registry', Scopes.workspace(workspace.id));

    return workspace;
  }

  /** Cleans the input and refuses it when invalid or when it shares a contact with another member. */
  private async checked(workspace: Workspace, input: MemberInput, self: string | null): Promise<MemberRecord> {
    const [record] = this.normalizer.normalize(workspace.phoneRegion, [input]);
    if (!record) {
      throw new Error('The domain core returned no record.');
    }
    if (!record.valid) {
      throw new InvalidInputError('Fix the highlighted fields.', { issues: record.issues });
    }

    const twinId = (await this.members.matchesByKey(workspace.id, RowClassifier.keys([record]))).find(
      (match) => match.memberId !== self,
    )?.memberId;
    const twin = twinId ? await this.members.findById(twinId) : null;
    if (twin) {
      throw new ConflictError(`${twin.fullName} already has this email, phone or member number.`, {
        member_id: twin.id,
      });
    }

    return record;
  }

  private fields(record: MemberRecord) {
    return {
      fullName: record.full_name ?? '',
      email: record.email,
      phone: record.phone,
      externalRef: record.external_ref,
      attributes: record.attributes,
    };
  }

  private record(user: User, action: string, member: Member) {
    return this.audit.record({
      actorId: user.id,
      workspaceId: member.workspaceId,
      action,
      targetType: 'member',
      targetId: member.id,
      payload: {},
    });
  }
}
