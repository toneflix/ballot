import type { User } from '../shared/entities';
import { InvalidInputError, NotFoundError } from '../shared/errors';
import type { AuditTrail, FileStore, StoredFile } from '../shared/ports';
import { CandidateStatement } from './add-candidate';
import type { BallotEditor } from './ballot-editor';
import { BallotLimits } from './ballot-limits';
import type { Candidate } from './entities';
import type { CandidateRepository } from './ports';

export interface CandidateChanges {
  name: string;
  statement: string | null;
}

const PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/** Edits, removes and sets photos for candidates already on the ballot. */
export class ManageCandidates {
  static readonly MAX_PHOTO_BYTES = 1024 * 1024;

  constructor(
    private readonly editor: BallotEditor,
    private readonly candidates: CandidateRepository,
    private readonly files: FileStore,
    private readonly audit: AuditTrail,
  ) {}

  async update(user: User, candidateId: string, changes: CandidateChanges): Promise<Candidate> {
    const candidate = await this.find(candidateId);
    const election = await this.editor.open(user, candidate.electionId);

    const name = changes.name.trim().replace(/\s+/g, ' ');
    if (!name || name.length > BallotLimits.MAX_TITLE_LENGTH) {
      throw new InvalidInputError(`Give the candidate a name of up to ${BallotLimits.MAX_TITLE_LENGTH} characters.`);
    }
    const updated = { ...candidate, name, statement: CandidateStatement.clean(changes.statement) };

    await this.candidates.update(updated);
    await this.record(user, election.workspaceId, 'candidate.updated', updated);

    return updated;
  }

  async remove(user: User, candidateId: string): Promise<void> {
    const candidate = await this.find(candidateId);
    const election = await this.editor.open(user, candidate.electionId);

    await this.candidates.delete(candidate.id);
    if (candidate.photoKey) {
      await this.files.delete(candidate.photoKey);
    }
    await this.record(user, election.workspaceId, 'candidate.removed', candidate);
  }

  async setPhoto(user: User, candidateId: string, body: ArrayBuffer, contentType: string): Promise<Candidate> {
    const candidate = await this.find(candidateId);
    const election = await this.editor.open(user, candidate.electionId);
    if (!PHOTO_TYPES.includes(contentType)) {
      throw new InvalidInputError('Upload a PNG, JPEG or WebP photo.');
    }
    if (body.byteLength === 0 || body.byteLength > ManageCandidates.MAX_PHOTO_BYTES) {
      throw new InvalidInputError('Photos can be up to 1 MB.');
    }

    const updated = { ...candidate, photoKey: `candidates/${candidate.id}/photo` };
    await this.files.put(updated.photoKey, { body, contentType });
    await this.candidates.update(updated);
    await this.record(user, election.workspaceId, 'candidate.photo_set', updated);

    return updated;
  }

  /** Candidate photos are public, like the ballot they appear on. */
  async photo(candidateId: string): Promise<StoredFile> {
    const candidate = await this.candidates.findById(candidateId);
    const file = candidate?.photoKey ? await this.files.get(candidate.photoKey) : null;
    if (!file) {
      throw new NotFoundError('No photo.');
    }

    return file;
  }

  private async find(candidateId: string): Promise<Candidate> {
    const candidate = await this.candidates.findById(candidateId);
    if (!candidate) {
      throw new NotFoundError('Candidate not found.');
    }

    return candidate;
  }

  private record(user: User, workspaceId: string, action: string, candidate: Candidate) {
    return this.audit.record({
      actorId: user.id,
      workspaceId,
      action,
      targetType: 'candidate',
      targetId: candidate.id,
      payload: { election_id: candidate.electionId, office_id: candidate.officeId, name: candidate.name },
    });
  }
}
