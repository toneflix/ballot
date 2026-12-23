import type { NominationSettings } from '../nominations/entities';
import type { NominationWindow } from '../nominations/nomination-window';
import type { NominationSettingsRepository } from '../nominations/ports';
import type { Election, Workspace } from '../shared/entities';
import type { AccreditationCalendar } from './accreditation-calendar';
import type { ElectionAccess } from './election-access';
import type { IdentityCheck } from './entities';
import { defaultPolicy } from './policy-defaults';
import type { AccreditationPolicyRepository } from './ports';

export interface PublicElection {
  election: Election;
  workspace: Workspace;
  accreditationOpen: boolean;
  votingOpen: boolean;
  identityCheck: IdentityCheck;
  idReview: boolean;
  nominations:
    | (Pick<NominationSettings, 'who' | 'secondersRequired' | 'opensAt' | 'closesAt'> & { open: boolean })
    | null;
}

/** What the voter pages need to know about an election before anyone has confirmed who they are. */
export class GetPublicElection {
  constructor(
    private readonly elections: ElectionAccess,
    private readonly policies: AccreditationPolicyRepository,
    private readonly nominationSettings: NominationSettingsRepository,
    private readonly calendar: AccreditationCalendar,
    private readonly nominationWindow: NominationWindow,
  ) {}

  async execute(electionId: string): Promise<PublicElection> {
    const { election, workspace } = await this.elections.find(electionId);
    const policy = (await this.policies.find(election.id)) ?? defaultPolicy(election.id);
    const settings = await this.nominationSettings.find(election.id);

    return {
      election,
      workspace,
      accreditationOpen: this.calendar.accreditationOpen(election, policy),
      votingOpen: this.calendar.votingOpen(election),
      identityCheck: policy.identityCheck,
      idReview: policy.methods.includes('id_review'),
      nominations: settings
        ? {
            who: settings.who,
            secondersRequired: settings.secondersRequired,
            opensAt: settings.opensAt,
            closesAt: settings.closesAt,
            open: this.nominationWindow.isOpen(election, settings),
          }
        : null,
    };
  }
}
