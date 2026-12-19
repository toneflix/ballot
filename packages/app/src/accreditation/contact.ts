import { InvalidInputError } from '../shared/errors';

/** Calling codes for the phone regions workspaces use. */
const CALLING_CODES: Record<string, string> = {
  NG: '234',
  GH: '233',
  KE: '254',
  ZA: '27',
  UG: '256',
  RW: '250',
  TZ: '255',
  GB: '44',
  US: '1',
  CA: '1',
};

export type ContactKind = 'email' | 'phone';

/** An email or phone number a voter typed, normalized the way the registry stores it. */
export class ContactInput {
  private constructor(
    readonly kind: ContactKind,
    readonly value: string,
  ) {}

  static parse(raw: string, phoneRegion: string): ContactInput {
    const text = raw.trim();

    if (text.includes('@')) {
      const email = text.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new InvalidInputError('Enter a valid email address or phone number.');
      }

      return new ContactInput('email', email);
    }

    const phone = ContactInput.toE164(text, phoneRegion);
    if (!phone) {
      throw new InvalidInputError('Enter a valid email address or phone number.');
    }

    return new ContactInput('phone', phone);
  }

  /** Converts a local or international number to E.164, using the region for numbers with a trunk 0. */
  static toE164(text: string, phoneRegion: string): string | null {
    const digits = text.replace(/[\s().-]/g, '');
    if (!/^\+?\d{6,16}$/.test(digits)) {
      return null;
    }

    if (digits.startsWith('+')) {
      return digits;
    }
    if (digits.startsWith('00')) {
      return `+${digits.slice(2)}`;
    }

    const callingCode = CALLING_CODES[phoneRegion.toUpperCase()];
    if (!callingCode) {
      return null;
    }

    return digits.startsWith('0') ? `+${callingCode}${digits.slice(1)}` : `+${callingCode}${digits}`;
  }

  get lookup(): { email?: string; phone?: string } {
    return this.kind === 'email' ? { email: this.value } : { phone: this.value };
  }
}

/** Hides most of a contact so it can be shown back to whoever typed it. */
export const Mask = {
  email(email: string): string {
    const [local = '', domain = ''] = email.split('@');

    return `${local.slice(0, 1)}•••••@${domain}`;
  },

  phone(phone: string): string {
    return `•••• ${phone.slice(-4)}`;
  },

  of(channel: 'email' | 'sms', contact: string): string {
    return channel === 'email' ? Mask.email(contact) : Mask.phone(contact);
  },
};
