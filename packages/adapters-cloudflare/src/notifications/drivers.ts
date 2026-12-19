/** An email ready to send. `summary` is a one-line description the log drivers print. */
export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
  summary: string;
}

/** An SMS ready to send. `summary` is a one-line description the log drivers print. */
export interface Sms {
  to: string;
  text: string;
  summary: string;
}

export interface EmailDriver {
  send(email: Email): Promise<void>;
}

export interface SmsDriver {
  send(sms: Sms): Promise<void>;
}

/** A provider refused or failed a message. Queue consumers retry these. */
export class DeliveryError extends Error {}
