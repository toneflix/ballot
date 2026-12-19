import type { Schemas } from '@ballot/api-client';

export type SentCode = Schemas['SentCode'];
export type VoterPurpose = 'vote' | 'nominate';

/**
 * Keeps a voter's progress in this browser tab only, so the next person on a shared device starts clean.
 * A receipt is handed over once and then removed.
 */
class VoterJourney {
  private static readonly PREFIX = 'ballot.voter.';

  saveCode(sent: SentCode, purpose: VoterPurpose, next: string | null): void {
    this.write(`code.${sent.challenge_id}`, { sent, purpose, next });
  }

  forgetCode(challengeId: string): void {
    sessionStorage.removeItem(`${VoterJourney.PREFIX}code.${challengeId}`);
  }

  code(challengeId: string): { sent: SentCode; purpose: VoterPurpose; next: string | null } | null {
    return this.read(`code.${challengeId}`);
  }

  saveReceipt(electionId: string, receipt: string): void {
    this.write(`receipt.${electionId}`, receipt);
  }

  takeReceipt(electionId: string): string | null {
    const receipt = this.read<string>(`receipt.${electionId}`);
    sessionStorage.removeItem(`${VoterJourney.PREFIX}receipt.${electionId}`);

    return receipt;
  }

  saveReviewToken(electionId: string, token: string): void {
    this.write(`review.${electionId}`, token);
  }

  reviewToken(electionId: string): string | null {
    return this.read(`review.${electionId}`);
  }

  forgetReview(electionId: string): void {
    sessionStorage.removeItem(`${VoterJourney.PREFIX}review.${electionId}`);
  }

  private write(key: string, value: unknown): void {
    sessionStorage.setItem(VoterJourney.PREFIX + key, JSON.stringify(value));
  }

  private read<T>(key: string): T | null {
    const raw = sessionStorage.getItem(VoterJourney.PREFIX + key);

    return raw === null ? null : (JSON.parse(raw) as T);
  }
}

export const voterJourney = new VoterJourney();

/** Where a voter goes after confirming who they are, kept to paths inside this election. */
export function safeNext(electionId: string, next: string | null, purpose: VoterPurpose): string {
  if (next?.startsWith(`/vote/${electionId}/`)) {
    return next;
  }

  return purpose === 'nominate' ? `/vote/${electionId}/nominate` : `/vote/${electionId}/ballot`;
}

const CHANNEL_LABELS = { email: 'email', sms: 'phone' } as const;

export const channelLabel = (channel: SentCode['channel']) => (channel ? CHANNEL_LABELS[channel] : 'contact');

export function longDate(iso: string | null): string | null {
  if (!iso) {
    return null;
  }

  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}
