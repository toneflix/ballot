import type { User } from '../shared/entities';
import { InvalidInputError, NotFoundError, UnauthenticatedError } from '../shared/errors';
import type { Page, PageRequest } from '../shared/pagination';
import type { AuditTrail, Clock, IdGenerator } from '../shared/ports';
import { SecretToken } from '../shared/secret-token';
import type { AccreditationCalendar } from './accreditation-calendar';
import { ContactInput } from './contact';
import type { ElectionAccess } from './election-access';
import type { IdReviewStatus, IdReviewView, ListedVoter, StoredFile, UploadedFile } from './entities';
import { defaultPolicy } from './policy-defaults';
import type {
  AccreditationPolicyRepository,
  AccreditationRepository,
  FileStore,
  HumanCheck,
  IdReviewRepository,
  VoterListReader,
} from './ports';
import type { IssuedPass, VoterPasses } from './voter-passes';

export interface IdReviewRequest {
  electionId: string;
  fullName: string;
  memberRef?: string | undefined;
  contact?: string | undefined;
  photo: UploadedFile;
  humanToken?: string | undefined;
  ip: string | null;
}

export interface IdReviewClaim {
  status: IdReviewStatus;
  pass: IssuedPass | null;
}

const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Umpire review of an uploaded ID, for voters the system cannot send a code to. The voter keeps a
 * review token to collect a voter pass once an umpire approves.
 */
export class IdReviews {
  static readonly MAX_PHOTO_BYTES = 5 * 1024 * 1024;

  constructor(
    private readonly elections: ElectionAccess,
    private readonly reviews: IdReviewRepository,
    private readonly voters: VoterListReader,
    private readonly policies: AccreditationPolicyRepository,
    private readonly accreditations: AccreditationRepository,
    private readonly passes: VoterPasses,
    private readonly files: FileStore,
    private readonly calendar: AccreditationCalendar,
    private readonly humans: HumanCheck,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async submit(request: IdReviewRequest): Promise<{ token: string }> {
    if (!(await this.humans.verify(request.humanToken, request.ip))) {
      throw new InvalidInputError("Tick the box to show you're not a robot, then try again.");
    }
    if (!PHOTO_TYPES.has(request.photo.contentType) || request.photo.body.byteLength > IdReviews.MAX_PHOTO_BYTES) {
      throw new InvalidInputError('Upload a JPEG, PNG or WebP photo under 5 MB.');
    }

    const { election, workspace } = await this.elections.find(request.electionId);
    const policy = (await this.policies.find(election.id)) ?? defaultPolicy(election.id);

    if (!this.calendar.accreditationOpen(election, policy)) {
      throw new InvalidInputError("Voting isn't open for this election yet.");
    }

    const voter = await this.match(election.id, workspace.phoneRegion, request);
    if (voter && (await this.reviews.findPendingForEntry(voter.entryId))) {
      throw new InvalidInputError('An umpire is already reviewing your ID. Check back soon.');
    }

    const id = this.ids.next();
    const token = SecretToken.generate();
    const photoKey = `id-reviews/${election.id}/${id}`;

    await this.files.put(photoKey, request.photo);
    await this.reviews.create({
      id,
      electionId: election.id,
      entryId: voter?.entryId ?? null,
      fullName: request.fullName.trim(),
      memberRef: request.memberRef?.trim() || null,
      contact: request.contact?.trim() || null,
      photoKey,
      tokenHash: await SecretToken.digest(token),
      status: 'pending',
      claimedAt: null,
      note: null,
      reviewedBy: null,
      reviewedAt: null,
      createdAt: this.clock.now().toISOString(),
    });

    return { token };
  }

  /** Reports a review's outcome to the voter and, the first time after approval, issues their voter pass. */
  async claim(token: string): Promise<IdReviewClaim> {
    const invalid = new UnauthenticatedError('This review link is not valid or was already used.');

    const review = await this.reviews.findByTokenHash(await SecretToken.digest(token));
    if (!review || review.claimedAt) {
      throw invalid;
    }
    if (review.status !== 'approved' || !review.entryId) {
      return { status: review.status, pass: null };
    }

    const voter = await this.voters.findByEntry(review.entryId);
    if (!voter || !(await this.reviews.claim(review.id, this.clock.now().toISOString()))) {
      throw invalid;
    }

    return { status: review.status, pass: await this.passes.issue(review.electionId, voter.entryId, 'vote') };
  }

  async list(user: User, electionId: string, status: IdReviewStatus, page: PageRequest): Promise<Page<IdReviewView>> {
    const election = await this.elections.require(user, electionId, 'review_ids');

    return this.reviews.list(election.id, status, page);
  }

  async photo(user: User, electionId: string, reviewId: string): Promise<StoredFile> {
    const election = await this.elections.require(user, electionId, 'review_ids');
    const review = await this.reviews.findById(reviewId);
    const file = review?.electionId === election.id ? await this.files.get(review.photoKey) : null;
    if (!file) {
      throw new NotFoundError('Photo not found.');
    }

    return file;
  }

  async decide(user: User, electionId: string, reviewId: string, approve: boolean, note: string | null): Promise<void> {
    const election = await this.elections.require(user, electionId, 'review_ids');
    const review = await this.reviews.findById(reviewId);
    if (!review || review.electionId !== election.id) {
      throw new NotFoundError('Review not found.');
    }
    if (approve && !review.entryId) {
      throw new InvalidInputError('This person is not on the voter list, so the review can only be rejected.');
    }

    const at = this.clock.now().toISOString();
    const decided = await this.reviews.decide(review.id, {
      status: approve ? 'approved' : 'rejected',
      note,
      reviewedBy: user.id,
      reviewedAt: at,
    });
    if (!decided) {
      throw new InvalidInputError('This review was already decided.');
    }

    if (approve && review.entryId && !(await this.accreditations.findByEntry(review.entryId))) {
      await this.accreditations.record({
        id: this.ids.next(),
        electionId: election.id,
        entryId: review.entryId,
        method: 'id_review',
        verifiedAt: at,
        reviewedBy: user.id,
      });
    }

    await this.audit.record({
      actorId: user.id,
      workspaceId: election.workspaceId,
      action: approve ? 'accreditation.id_approved' : 'accreditation.id_rejected',
      targetType: 'id_review',
      targetId: review.id,
      payload: { election_id: election.id, entry_id: review.entryId, note },
    });
  }

  /** Matches the request to a listed voter by member number first, then by a contact the registry holds. */
  private async match(electionId: string, phoneRegion: string, request: IdReviewRequest): Promise<ListedVoter | null> {
    const memberRef = request.memberRef?.trim();
    if (memberRef) {
      const byRef = await this.voters.findByMemberRef(electionId, memberRef);
      if (byRef) {
        return byRef;
      }
    }

    const contact = request.contact?.trim();
    if (!contact) {
      return null;
    }

    try {
      const matches = await this.voters.findByContact(electionId, ContactInput.parse(contact, phoneRegion).lookup, 2);

      return matches.length === 1 ? (matches[0] ?? null) : null;
    } catch {
      return null;
    }
  }
}
