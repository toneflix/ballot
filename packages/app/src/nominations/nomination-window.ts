import type { AccreditationCalendar } from '../accreditation/accreditation-calendar';
import type { Election } from '../shared/entities';
import type { NominationSettings } from './entities';

/** Nominations run while the ballot is still editable, inside the window managers set, until closed. */
export class NominationWindow {
  constructor(private readonly calendar: AccreditationCalendar) {}

  isOpen(election: Election, settings: NominationSettings | null): settings is NominationSettings {
    if (!settings || settings.closedAt) {
      return false;
    }
    if (election.status !== 'draft' && election.status !== 'nomination') {
      return false;
    }

    return this.calendar.within(settings.opensAt, settings.closesAt);
  }
}
