import type { ElectionAccess } from '../accreditation/election-access';
import type { User } from '../shared/entities';
import { InvalidInputError, NotFoundError } from '../shared/errors';
import type { Page, PageRequest } from '../shared/pagination';
import type { AuditTrail, Clock } from '../shared/ports';
import type {
  NominationCounts,
  NominationOffice,
  NominationSettings,
  NominationStage,
  NominationView,
} from './entities';
import type {
  CandidateWriter,
  NominationRepository,
  NominationRules,
  NominationSettingsRepository,
  OfficeReader,
} from './ports';
import { facts, MAX_OFFICES } from './voter-nominations';

export type SettingsInput = Omit<NominationSettings, 'electionId' | 'closedAt' | 'updatedAt'>;

export interface NominationSummary extends NominationCounts {
  offices: NominationOffice[];
}

export interface StagedNomination {
  nomination: NominationView;
  stage: NominationStage;
}

const DECISION_ERRORS: Record<string, string> = {
  not_ready: 'A nomination can be approved once it has its seconders and the nominee has accepted.',
  not_open: 'This nomination was already decided or withdrawn.',
};

/** The organizer side of nominations: rules, the review board, decisions and closing into candidates. */
export class NominationDesk {
  static readonly CLOSE_BATCH = 100;
  static readonly MAX_CLOSE_BATCHES = 50;

  constructor(
    private readonly elections: ElectionAccess,
    private readonly settings: NominationSettingsRepository,
    private readonly nominations: NominationRepository,
    private readonly offices: OfficeReader,
    private readonly candidates: CandidateWriter,
    private readonly rules: NominationRules,
    private readonly audit: AuditTrail,
    private readonly clock: Clock,
  ) {}

  async getSettings(user: User, electionId: string): Promise<NominationSettings | null> {
    const election = await this.elections.require(user, electionId, 'run_nominations');

    return this.settings.find(election.id);
  }

  async saveSettings(user: User, electionId: string, input: SettingsInput): Promise<NominationSettings> {
    const election = await this.elections.require(user, electionId, 'run_nominations');
    const current = await this.settings.find(election.id);
    if (current?.closedAt) {
      throw new InvalidInputError('Nominations for this election are closed.');
    }
    if ('error' in this.rules.validate(input)) {
      throw new InvalidInputError('Seconders must be between 0 and 10, and nominations per person between 1 and 10.');
    }
    if (input.opensAt && input.closesAt && input.opensAt >= input.closesAt) {
      throw new InvalidInputError('Nominations must close after they open.');
    }

    const settings: NominationSettings = {
      ...input,
      electionId: election.id,
      closedAt: null,
      updatedAt: this.clock.now().toISOString(),
    };

    await this.settings.save(settings, user.id);
    await this.audit.record({
      actorId: user.id,
      workspaceId: election.workspaceId,
      action: 'nomination.rules_set',
      targetType: 'election',
      targetId: election.id,
      payload: {
        who: settings.who,
        seconders_required: settings.secondersRequired,
        per_person_per_office: settings.perPersonPerOffice,
        allow_self: settings.allowSelf,
        show_public: settings.showPublic,
        opens_at: settings.opensAt,
        closes_at: settings.closesAt,
      },
    });

    return settings;
  }

  async list(
    user: User,
    electionId: string,
    officeId: string | undefined,
    page: PageRequest,
  ): Promise<{ settings: NominationSettings; page: Page<StagedNomination> }> {
    const election = await this.elections.require(user, electionId, 'run_nominations');
    const settings = await this.mustHaveSettings(election.id);
    const nominations = await this.nominations.list(election.id, officeId, page);
    const staged: Page<StagedNomination> = {
      ...nominations,
      items: nominations.items.map((nomination) => ({
        nomination,
        stage: this.rules.stage(settings, facts(nomination)),
      })),
    };

    return { settings, page: staged };
  }

  async counts(user: User, electionId: string): Promise<NominationSummary> {
    const election = await this.elections.require(user, electionId, 'run_nominations');
    const settings = await this.mustHaveSettings(election.id);

    const [counts, offices] = await Promise.all([
      this.nominations.counts(election.id, settings.secondersRequired),
      this.offices.listForElection(election.id, MAX_OFFICES),
    ]);

    return { ...counts, offices };
  }

  async decide(
    user: User,
    electionId: string,
    nominationId: string,
    approve: boolean,
    note: string | null,
  ): Promise<void> {
    const election = await this.elections.require(user, electionId, 'run_nominations');
    const settings = await this.mustHaveSettings(election.id);
    const nomination = await this.nominations.findById(nominationId);
    if (!nomination || nomination.electionId !== election.id) {
      throw new NotFoundError('Nomination not found.');
    }
    if (settings.closedAt) {
      throw new InvalidInputError('Nominations for this election are closed.');
    }

    const checked = this.rules.checkDecision(settings, facts(nomination), approve);
    if ('error' in checked) {
      throw new InvalidInputError(DECISION_ERRORS[checked.error] ?? 'This nomination cannot be decided now.');
    }
    if (!approve && !note?.trim()) {
      throw new InvalidInputError('Give a reason for rejecting the nomination.');
    }

    const decided = await this.nominations.decide(nomination.id, {
      status: approve ? 'approved' : 'rejected',
      note: note?.trim() || null,
      by: user.id,
      at: this.clock.now().toISOString(),
    });
    if (!decided) {
      throw new InvalidInputError(DECISION_ERRORS.not_open);
    }

    await this.audit.record({
      actorId: user.id,
      workspaceId: election.workspaceId,
      action: approve ? 'nomination.approved' : 'nomination.rejected',
      targetType: 'nomination',
      targetId: nomination.id,
      payload: { election_id: election.id, note: note?.trim() || null },
    });
  }

  /**
   * Closes nominations and adds every approved nominee to the ballot as a candidate. The candidate writer
   * returns the existing candidate for a nominee already on the office, so running it again adds nobody twice.
   */
  async close(user: User, electionId: string): Promise<{ candidatesAdded: number }> {
    const election = await this.elections.require(user, electionId, 'run_nominations');
    const settings = await this.mustHaveSettings(election.id);
    if (election.status !== 'draft' && election.status !== 'nomination') {
      throw new InvalidInputError('Candidates can only be added before accreditation starts.');
    }

    if (!settings.closedAt) {
      await this.settings.markClosed(election.id, this.clock.now().toISOString());
    }

    let added = 0;
    for (let batch = 0; batch < NominationDesk.MAX_CLOSE_BATCHES; batch++) {
      const approved = await this.nominations.approvedWithoutCandidate(election.id, NominationDesk.CLOSE_BATCH);

      for (const nomination of approved) {
        const candidateId = await this.candidates.add({
          electionId: election.id,
          officeId: nomination.officeId,
          memberId: nomination.nomineeMemberId,
          name: nomination.nomineeName,
          photoKey: nomination.photoKey,
          statement: nomination.statement,
        });
        await this.nominations.linkCandidate(nomination.id, candidateId);
      }

      added += approved.length;
      if (approved.length < NominationDesk.CLOSE_BATCH) {
        break;
      }
    }

    await this.audit.record({
      actorId: user.id,
      workspaceId: election.workspaceId,
      action: 'nomination.closed',
      targetType: 'election',
      targetId: election.id,
      payload: { candidates_added: added },
    });

    return { candidatesAdded: added };
  }

  private async mustHaveSettings(electionId: string): Promise<NominationSettings> {
    const settings = await this.settings.find(electionId);
    if (!settings) {
      throw new NotFoundError('Nominations have not been set up for this election.');
    }

    return settings;
  }
}
