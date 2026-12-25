import type { AccessControl } from '../access/access-control';
import type { NominationSettingsRepository } from '../nominations/ports';
import type { VoterListRepository } from '../registry/ports';
import type { Election, ElectionStatus } from '../shared/entities';
import type { Clock } from '../shared/ports';
import { BallotLimits } from './ballot-limits';
import type { OfficeRepository } from './ports';

/** The stages managers open, in order. */
export const ELECTION_STAGES = ['nomination', 'accreditation', 'open'] as const;

export type ElectionStage = (typeof ELECTION_STAGES)[number];

export const STAGE_BLOCKERS = [
  'nominations_not_set_up',
  'nominations_closed',
  'nominations_not_closed',
  'no_voters',
  'no_offices',
  'offices_without_candidates',
  'too_few_umpires',
  'closing_time_passed',
] as const;

/** Something to fix before a stage can open. */
export interface StageBlocker {
  code: (typeof STAGE_BLOCKERS)[number];
  message: string;
}

/** Decides which stages an election can move to and what is still missing for each. */
export class StageChecks {
  private static readonly NAMED_OFFICES = 3;

  constructor(
    private readonly offices: OfficeRepository,
    private readonly voters: VoterListRepository,
    private readonly access: AccessControl,
    private readonly nominations: NominationSettingsRepository,
    private readonly clock: Clock,
    private readonly minUmpires: number,
  ) {}

  /** The stages after `status`. Elections only move forward, and may skip a stage. */
  ahead(status: ElectionStatus): ElectionStage[] {
    if (status === 'draft') {
      return [...ELECTION_STAGES];
    }

    const current = ELECTION_STAGES.indexOf(status as ElectionStage);

    return current === -1 ? [] : ELECTION_STAGES.slice(current + 1);
  }

  async blockers(election: Election, stage: ElectionStage): Promise<StageBlocker[]> {
    switch (stage) {
      case 'nomination':
        return this.forNominations(election);
      case 'accreditation':
        return this.forAccreditation(election);
      case 'open':
        return this.forVoting(election);
    }
  }

  private async forNominations(election: Election): Promise<StageBlocker[]> {
    const settings = await this.nominations.find(election.id);
    if (!settings) {
      return [{ code: 'nominations_not_set_up', message: 'Set up nominations first.' }];
    }

    return settings.closedAt ? [{ code: 'nominations_closed', message: 'Nominations are already closed.' }] : [];
  }

  private async forAccreditation(election: Election): Promise<StageBlocker[]> {
    const [settings, voters] = await Promise.all([
      this.nominations.find(election.id),
      this.voters.countListed(election.id),
    ]);
    const blockers: StageBlocker[] = [];

    if (settings && !settings.closedAt) {
      blockers.push({
        code: 'nominations_not_closed',
        message: 'Close nominations, so approved nominees become candidates.',
      });
    }
    if (voters === 0) {
      blockers.push({ code: 'no_voters', message: 'Add people to the voter list.' });
    }

    return blockers;
  }

  private async forVoting(election: Election): Promise<StageBlocker[]> {
    const [blockers, offices, empty, umpires] = await Promise.all([
      this.forAccreditation(election),
      this.offices.countForElection(election.id),
      this.offices.titlesWithoutCandidates(election.id, BallotLimits.MAX_OFFICES),
      this.access.countHoldersOn(election.id, 'sign_result'),
    ]);

    if (offices === 0) {
      blockers.push({ code: 'no_offices', message: 'Add at least one office to the ballot.' });
    }
    if (empty.length > 0) {
      blockers.push({
        code: 'offices_without_candidates',
        message: `Add a candidate for ${StageChecks.names(empty)}.`,
      });
    }
    if (umpires < this.minUmpires) {
      blockers.push({
        code: 'too_few_umpires',
        message: `Assign at least ${this.minUmpires} umpires. You have ${umpires}.`,
      });
    }
    if (election.closesAt && new Date(election.closesAt) <= this.clock.now()) {
      blockers.push({ code: 'closing_time_passed', message: 'Pick a later closing time. This one has passed.' });
    }

    return blockers;
  }

  private static names(titles: string[]): string {
    const named = titles.slice(0, StageChecks.NAMED_OFFICES);
    const rest = titles.length - named.length;

    return rest > 0 ? `${named.join(', ')} and ${rest} more` : named.join(', ');
  }
}
