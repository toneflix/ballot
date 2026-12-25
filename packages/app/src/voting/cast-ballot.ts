import type { AccreditationCalendar } from '../accreditation/accreditation-calendar';
import type { ElectionAccess } from '../accreditation/election-access';
import type { AccreditationRepository, VoterListReader } from '../accreditation/ports';
import type { VoterPasses } from '../accreditation/voter-passes';
import type { Election, Workspace } from '../shared/entities';
import { ForbiddenError, InvalidInputError } from '../shared/errors';
import type { Clock } from '../shared/ports';
import type { BallotChoice, BallotSheet, CastReceipt } from './entities';
import { AlreadyVotedError, type BallotBox, type BallotRules, type BallotSheetReader } from './ports';

export interface VoterBallot {
  election: Election;
  workspace: Workspace;
  sheet: BallotSheet;
  voted: boolean;
}

const BALLOT_ERRORS: Record<string, string> = {
  missing_office: 'Pick someone or abstain for every position.',
  duplicate_office: 'Pick only once for each position.',
  unknown_office: 'This ballot has changed. Reload and try again.',
  unknown_candidate: 'This ballot has changed. Reload and try again.',
  abstain_not_allowed: 'You have to pick someone for one of the positions.',
};

/**
 * Shows an accredited voter their ballot and casts it. The ballot box stores the ballot with no link
 * to the voter; the voter pass is spent on success.
 */
export class CastBallot {
  constructor(
    private readonly elections: ElectionAccess,
    private readonly passes: VoterPasses,
    private readonly accreditations: AccreditationRepository,
    private readonly voters: VoterListReader,
    private readonly sheets: BallotSheetReader,
    private readonly box: BallotBox,
    private readonly rules: BallotRules,
    private readonly calendar: AccreditationCalendar,
    private readonly clock: Clock,
  ) {}

  async ballot(passToken: string | undefined, electionId: string): Promise<VoterBallot> {
    const { election, workspace } = await this.elections.find(electionId);
    const pass = await this.passes.resolve(passToken, election.id, 'vote');

    return {
      election,
      workspace,
      sheet: await this.sheets.forElection(election.id),
      voted: await this.box.hasVoted(election.id, pass.entryId),
    };
  }

  async cast(passToken: string | undefined, electionId: string, choices: BallotChoice[]): Promise<CastReceipt> {
    const { election } = await this.elections.find(electionId);
    const pass = await this.passes.resolve(passToken, election.id, 'vote');

    if (!this.calendar.votingOpen(election)) {
      throw new ForbiddenError("Voting isn't open right now.");
    }
    if (!(await this.voters.findByEntry(pass.entryId)) || !(await this.accreditations.findByEntry(pass.entryId))) {
      throw new ForbiddenError("Confirm it's you before you vote.");
    }

    const sheet = await this.sheets.forElection(election.id);
    const checked = this.rules.validate(sheet, choices);
    if ('error' in checked) {
      throw new InvalidInputError(BALLOT_ERRORS[checked.error.kind] ?? 'This ballot is not valid.');
    }

    try {
      const receipt = await this.box.cast(election.id, {
        entryId: pass.entryId,
        votedOn: this.clock.now().toISOString().slice(0, 10),
        sheet,
        choices: checked.ok,
      });
      await this.passes.revoke(pass);

      return receipt;
    } catch (error) {
      if (error instanceof AlreadyVotedError) {
        await this.passes.revoke(pass);
        throw new ForbiddenError('You have already voted in this election.');
      }
      throw error;
    }
  }
}
