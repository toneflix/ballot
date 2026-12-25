import type { ElectionAccess } from '../accreditation/election-access';
import type { ListedVoter, UploadedFile } from '../accreditation/entities';
import type { AccreditationRepository, FileStore, HumanCheck, VoterListReader } from '../accreditation/ports';
import type { VoterPasses } from '../accreditation/voter-passes';
import { BallotLimits } from '../elections/ballot-limits';
import type { Election } from '../shared/entities';
import { ForbiddenError, InvalidInputError, NotFoundError, UnauthenticatedError } from '../shared/errors';
import type { AppConfig, AuditTrail, Clock, IdGenerator, Notifier } from '../shared/ports';
import { SecretToken } from '../shared/secret-token';
import type { NominationOffice, NominationSettings, NominationStage, NominationView } from './entities';
import type { NominationWindow } from './nomination-window';
import type { NominationRepository, NominationRules, NominationSettingsRepository, OfficeReader } from './ports';

export interface NominationInput {
  officeId: string;
  nomineeMemberId: string;
  reason: string;
  nominatorName?: string | undefined;
}

/** Bot-check details, needed when someone nominates without a voter pass. */
export interface HumanProof {
  token?: string | undefined;
  ip: string | null;
}

export interface NominationForm {
  offices: NominationOffice[];
  nominator: { name: string } | null;
}

const RULE_ERRORS: Record<string, string> = {
  self_nomination: 'You cannot nominate yourself in this election.',
  limit_reached: 'You have already made the nominations allowed for this office.',
  self_second: 'The nominator and the nominee cannot second a nomination.',
  already_seconded: 'You have already seconded this nomination.',
  not_open: 'This nomination is no longer open.',
};

const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const MAX_OFFICES = 50;

/** The voter side of nominations: nominating, seconding, and the nominee's answer. */
export class VoterNominations {
  constructor(
    private readonly elections: ElectionAccess,
    private readonly settings: NominationSettingsRepository,
    private readonly nominations: NominationRepository,
    private readonly offices: OfficeReader,
    private readonly voters: VoterListReader,
    private readonly accreditations: AccreditationRepository,
    private readonly passes: VoterPasses,
    private readonly files: FileStore,
    private readonly humans: HumanCheck,
    private readonly rules: NominationRules,
    private readonly window: NominationWindow,
    private readonly notifier: Notifier,
    private readonly audit: AuditTrail,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly config: AppConfig,
  ) {}

  async form(passToken: string | undefined, electionId: string): Promise<NominationForm> {
    const { election, settings } = await this.openElection(electionId);
    const nominator = await this.nominator(passToken, election, settings);

    return {
      offices: await this.offices.listForElection(election.id, MAX_OFFICES),
      nominator: nominator ? { name: nominator.fullName } : null,
    };
  }

  async searchNominees(
    passToken: string | undefined,
    electionId: string,
    query: string,
    proof: HumanProof,
  ): Promise<ListedVoter[]> {
    const { election, settings } = await this.openElection(electionId);
    const nominator = await this.nominator(passToken, election, settings);

    await this.ensureHuman(nominator, proof);
    if (query.trim().length < 2) {
      return [];
    }

    return this.voters.searchByName(election.id, query.trim(), 10);
  }

  async submit(
    passToken: string | undefined,
    electionId: string,
    input: NominationInput,
    proof: HumanProof,
  ): Promise<NominationView> {
    const { election, workspace, settings } = await this.openElection(electionId);
    const nominator = await this.nominator(passToken, election, settings);
    const nominatorName = nominator?.fullName ?? input.nominatorName?.trim();

    await this.ensureHuman(nominator, proof);
    if (!nominatorName) {
      throw new InvalidInputError('Tell the organizers who is making this nomination.');
    }

    const office = await this.offices.findById(input.officeId);
    const nominee = await this.voters.findByMember(election.id, input.nomineeMemberId);
    if (!office || office.electionId !== election.id || !nominee) {
      throw new NotFoundError("We can't find that person or office in this election.");
    }

    const made = nominator ? await this.nominations.countByNominator(office.id, nominator.entryId) : 0;
    const checked = this.rules.checkNew(settings, nominator?.memberId === nominee.memberId, made);
    if ('error' in checked) {
      throw new InvalidInputError(RULE_ERRORS[checked.error] ?? 'This nomination breaks the election rules.');
    }

    const id = this.ids.next();
    const token = SecretToken.generate();
    const created = await this.nominations.create({
      id,
      electionId: election.id,
      officeId: office.id,
      nomineeMemberId: nominee.memberId,
      nominatorEntryId: nominator?.entryId ?? null,
      nominatorName,
      reason: input.reason.trim(),
      statement: null,
      photoKey: null,
      nomineeTokenHash: await SecretToken.digest(token),
      status: 'open',
      seconds: 0,
      acceptedAt: null,
      decisionNote: null,
      decidedBy: null,
      decidedAt: null,
      candidateId: null,
      createdAt: this.clock.now().toISOString(),
    });
    if (!created) {
      throw new InvalidInputError(
        `${nominee.fullName} is already nominated for ${office.title}. Back that nomination instead.`,
      );
    }

    await this.notifyNominee(nominee, office, election, workspace.name, token);
    await this.audit.record({
      actorId: null,
      workspaceId: election.workspaceId,
      action: 'nomination.submitted',
      targetType: 'nomination',
      targetId: id,
      payload: {
        election_id: election.id,
        office_id: office.id,
        nominee_member_id: nominee.memberId,
        nominator_entry_id: nominator?.entryId ?? null,
      },
    });

    return this.mustFind(id);
  }

  /** A nomination as seconders see it. Rejected and withdrawn nominations are not shown. */
  async view(
    nominationId: string,
  ): Promise<{ nomination: NominationView; stage: NominationStage; settings: NominationSettings }> {
    const nomination = await this.mustFind(nominationId);
    const settings = await this.settings.find(nomination.electionId);

    if (!settings || nomination.status === 'rejected' || nomination.status === 'withdrawn') {
      throw new NotFoundError('Nomination not found.');
    }

    return { nomination, settings, stage: this.rules.stage(settings, facts(nomination)) };
  }

  async second(passToken: string | undefined, nominationId: string): Promise<NominationView> {
    const nomination = await this.mustFind(nominationId);
    const { election, settings } = await this.openElection(nomination.electionId);
    const seconder = await this.listedNominator(passToken, election, settings);

    const checked = this.rules.checkSecond(settings, facts(nomination), {
      isNominator: nomination.nominatorEntryId === seconder.entryId,
      isNominee: nomination.nomineeMemberId === seconder.memberId,
      alreadySeconded: await this.nominations.hasSeconded(nomination.id, seconder.entryId),
    });
    if ('error' in checked) {
      throw new InvalidInputError(RULE_ERRORS[checked.error] ?? 'You cannot second this nomination.');
    }

    if (!(await this.nominations.addSecond(nomination.id, seconder.entryId, this.clock.now().toISOString()))) {
      throw new InvalidInputError(RULE_ERRORS.already_seconded);
    }
    await this.audit.record({
      actorId: null,
      workspaceId: election.workspaceId,
      action: 'nomination.seconded',
      targetType: 'nomination',
      targetId: nomination.id,
      payload: { election_id: election.id, entry_id: seconder.entryId },
    });

    return this.mustFind(nomination.id);
  }

  async invitation(
    token: string,
  ): Promise<{ nomination: NominationView; stage: NominationStage; settings: NominationSettings }> {
    const nomination = await this.byNomineeToken(token);

    return this.view(nomination.id);
  }

  /** The nominee accepts with an optional statement, or declines. Declining also withdraws an earlier acceptance. */
  async respond(token: string, accept: boolean, statement: string | null): Promise<NominationView> {
    const nomination = await this.byNomineeToken(token);
    const { election } = await this.openElection(nomination.electionId);
    if (nomination.status !== 'open') {
      throw new InvalidInputError(RULE_ERRORS.not_open);
    }
    if (accept && statement && statement.trim().length > BallotLimits.MAX_STATEMENT_LENGTH) {
      throw new InvalidInputError(`Keep your statement to ${BallotLimits.MAX_STATEMENT_LENGTH} characters.`);
    }

    await this.nominations.respond(nomination.id, {
      acceptedAt: accept ? this.clock.now().toISOString() : null,
      statement: accept ? statement?.trim() || null : null,
      withdraw: !accept,
    });
    await this.audit.record({
      actorId: null,
      workspaceId: election.workspaceId,
      action: accept ? 'nomination.accepted' : 'nomination.withdrawn',
      targetType: 'nomination',
      targetId: nomination.id,
      payload: { election_id: election.id },
    });

    return this.mustFind(nomination.id);
  }

  async uploadPhoto(token: string, photo: UploadedFile): Promise<void> {
    const nomination = await this.byNomineeToken(token);
    await this.openElection(nomination.electionId);
    if (!PHOTO_TYPES.has(photo.contentType) || photo.body.byteLength > MAX_PHOTO_BYTES) {
      throw new InvalidInputError('Upload a JPEG, PNG or WebP photo under 5 MB.');
    }

    const key = `nominees/${nomination.electionId}/${nomination.id}`;
    await this.files.put(key, photo);
    await this.nominations.setPhoto(nomination.id, key);
  }

  /** Nominating without a voter pass needs the bot check. */
  private async ensureHuman(nominator: ListedVoter | null, proof: HumanProof): Promise<void> {
    if (!nominator && !(await this.humans.verify(proof.token, proof.ip))) {
      throw new InvalidInputError("Tick the box to show you're not a robot, then try again.");
    }
  }

  private async openElection(electionId: string) {
    const { election, workspace } = await this.elections.find(electionId);
    const settings = await this.settings.find(election.id);
    if (!this.window.isOpen(election, settings)) {
      throw new ForbiddenError("Nominations aren't open right now.");
    }

    return { election, workspace, settings };
  }

  /** The confirmed nominator, or null when anyone may nominate and no pass was given. */
  private async nominator(
    passToken: string | undefined,
    election: Election,
    settings: NominationSettings,
  ): Promise<ListedVoter | null> {
    if (settings.who === 'anyone' && !passToken) {
      return null;
    }

    return this.listedNominator(passToken, election, settings);
  }

  private async listedNominator(
    passToken: string | undefined,
    election: Election,
    settings: NominationSettings,
  ): Promise<ListedVoter> {
    const pass = await this.passes.resolve(passToken, election.id, 'nominate');
    const voter = await this.voters.findByEntry(pass.entryId);
    if (!voter) {
      throw new UnauthenticatedError("Confirm it's you to carry on.");
    }
    if (settings.who === 'accredited_voters' && !(await this.accreditations.findByEntry(voter.entryId))) {
      throw new ForbiddenError("Only voters who've checked in can take part in nominations.");
    }

    return voter;
  }

  private async notifyNominee(
    nominee: ListedVoter,
    office: NominationOffice,
    election: Election,
    workspaceName: string,
    token: string,
  ) {
    const channel = nominee.email ? 'email' : nominee.phone ? 'sms' : null;
    const to = nominee.email ?? nominee.phone;
    if (!channel || !to) {
      return;
    }

    const url = new URL(`/vote/${election.slug}/nominations/respond`, this.config.appUrl);
    url.searchParams.set('token', token);

    await this.notifier.sendNominationNotice({
      channel,
      to,
      name: nominee.fullName,
      officeTitle: office.title,
      electionTitle: election.title,
      workspaceName,
      url: url.toString(),
    });
  }

  private async byNomineeToken(token: string): Promise<NominationView> {
    const nomination = await this.nominations.findByNomineeTokenHash(await SecretToken.digest(token));
    if (!nomination) {
      throw new NotFoundError('This nomination link is not valid.');
    }

    return nomination;
  }

  private async mustFind(id: string): Promise<NominationView> {
    const nomination = await this.nominations.findById(id);
    if (!nomination) {
      throw new NotFoundError('Nomination not found.');
    }

    return nomination;
  }
}

export const facts = (nomination: NominationView) => ({
  status: nomination.status,
  seconds: nomination.seconds,
  accepted: nomination.acceptedAt !== null,
});
