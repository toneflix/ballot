import type { Election } from '../shared/entities';
import type { Clock } from '../shared/ports';
import type { AccreditationPolicy } from './entities';

/** Answers whether accreditation and voting are open for an election right now. */
export class AccreditationCalendar {
  constructor(private readonly clock: Clock) {}

  accreditationOpen(election: Election, policy: AccreditationPolicy): boolean {
    if (election.status !== 'accreditation' && election.status !== 'open') {
      return false;
    }

    return this.within(policy.startsAt, policy.endsAt);
  }

  votingOpen(election: Election): boolean {
    return election.status === 'open' && this.within(election.opensAt, election.closesAt);
  }

  within(startsAt: string | null, endsAt: string | null): boolean {
    const now = this.clock.now();

    return (!startsAt || new Date(startsAt) <= now) && (!endsAt || now < new Date(endsAt));
  }
}
