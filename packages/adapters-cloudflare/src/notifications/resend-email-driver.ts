import { DeliveryError, type Email, type EmailDriver } from './drivers';

/** Sends email through Resend's REST API. */
export class ResendEmailDriver implements EmailDriver {
  static readonly ENDPOINT = 'https://api.resend.com/emails';

  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly fetcher: typeof fetch = (...args) => fetch(...args),
  ) {}

  async send(email: Email): Promise<void> {
    const response = await this.fetcher(ResendEmailDriver.ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: this.from,
        to: [email.to],
        subject: email.subject,
        text: email.text,
        html: email.html,
      }),
    });

    if (!response.ok) {
      throw new DeliveryError(`Resend refused the email with status ${response.status}.`);
    }
  }
}
