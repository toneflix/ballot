import type { User } from '../shared/entities';
import { InvalidInputError, NotFoundError } from '../shared/errors';
import type { AuditTrail, Clock, IdGenerator } from '../shared/ports';
import type { BallotEditor } from './ballot-editor';
import { BallotLimits } from './ballot-limits';
import type { Office } from './entities';
import type { OfficeRepository } from './ports';

export interface OfficeInput {
  title: string;
  seats: number;
  allowAbstain: boolean;
}

/** Adds, edits and removes the offices on an election's ballot. */
export class ManageOffices {
  constructor(
    private readonly editor: BallotEditor,
    private readonly offices: OfficeRepository,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async add(user: User, electionId: string, input: OfficeInput): Promise<Office> {
    const election = await this.editor.open(user, electionId);
    const count = await this.offices.countForElection(election.id);
    if (count >= BallotLimits.MAX_OFFICES) {
      throw new InvalidInputError(`An election can have up to ${BallotLimits.MAX_OFFICES} positions.`);
    }

    const office: Office = {
      id: this.ids.next(),
      electionId: election.id,
      ...this.clean(input),
      position: count,
      createdAt: this.clock.now().toISOString(),
    };

    await this.offices.create(office);
    await this.record(user, election.workspaceId, 'office.added', office);

    return office;
  }

  async update(user: User, officeId: string, input: OfficeInput): Promise<Office> {
    const office = await this.find(officeId);
    const election = await this.editor.open(user, office.electionId);
    const updated = { ...office, ...this.clean(input) };

    await this.offices.update(updated);
    await this.record(user, election.workspaceId, 'office.updated', updated);

    return updated;
  }

  async remove(user: User, officeId: string): Promise<void> {
    const office = await this.find(officeId);
    const election = await this.editor.open(user, office.electionId);

    await this.offices.delete(office.id);
    await this.record(user, election.workspaceId, 'office.removed', office);
  }

  private async find(officeId: string): Promise<Office> {
    const office = await this.offices.findById(officeId);
    if (!office) {
      throw new NotFoundError('Position not found.');
    }

    return office;
  }

  private clean(input: OfficeInput): OfficeInput {
    const title = input.title.trim().replace(/\s+/g, ' ');
    if (!title || title.length > BallotLimits.MAX_TITLE_LENGTH) {
      throw new InvalidInputError(`Give the position a name of up to ${BallotLimits.MAX_TITLE_LENGTH} characters.`);
    }
    if (!Number.isInteger(input.seats) || input.seats < 1 || input.seats > BallotLimits.MAX_SEATS) {
      throw new InvalidInputError(`A position has between 1 and ${BallotLimits.MAX_SEATS} seats.`);
    }

    return { title, seats: input.seats, allowAbstain: input.allowAbstain };
  }

  private record(user: User, workspaceId: string, action: string, office: Office) {
    return this.audit.record({
      actorId: user.id,
      workspaceId,
      action,
      targetType: 'office',
      targetId: office.id,
      payload: { election_id: office.electionId, title: office.title, seats: office.seats },
    });
  }
}
