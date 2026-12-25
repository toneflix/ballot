const regions = new Intl.DisplayNames(['en'], { type: 'region' });

export function countryName(code: string): string {
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');
}

export function shortDate(iso: string | null): string {
  if (!iso) {
    return 'not set';
  }

  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
}

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super admin',
  support: 'Support',
  owner: 'Owner',
  admin: 'Admin',
  registrar: 'Registrar',
  election_manager: 'Election manager',
  umpire: 'Umpire',
  accreditation_officer: 'Accreditation officer',
  observer: 'Observer',
};

export const roleLabel = (role: string) => ROLE_LABELS[role] ?? role;

const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  nomination: 'Nominations open',
  accreditation: 'Voter check-in open',
  open: 'Voting open',
  closed: 'Closed',
  published: 'Published',
};

export const statusLabel = (status: string) => STATUS_LABELS[status] ?? status;

export function dateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

/** First and last characters of a hash, enough to compare by eye. */
export const shortHash = (hash: string) => `${hash.slice(0, 6)}…${hash.slice(-4)}`;
