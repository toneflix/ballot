import { DeliveryError, type Sms, type SmsDriver } from './drivers';

/** Per-recipient status codes Africa's Talking uses for accepted messages: processed, sent, queued. */
const ACCEPTED = new Set([100, 101, 102]);

interface MessagingResponse {
  SMSMessageData?: { Recipients?: Array<{ statusCode?: number; status?: string }> };
}

/** Sends SMS through Africa's Talking. The username `sandbox` uses their sandbox host. */
export class AfricasTalkingSmsDriver implements SmsDriver {
  static readonly LIVE = 'https://api.africastalking.com/version1/messaging';
  static readonly SANDBOX = 'https://api.sandbox.africastalking.com/version1/messaging';

  constructor(
    private readonly apiKey: string,
    private readonly username: string,
    private readonly senderId: string,
    private readonly fetcher: typeof fetch = (...args) => fetch(...args),
  ) {}

  async send(sms: Sms): Promise<void> {
    const body = new URLSearchParams({ username: this.username, to: sms.to, message: sms.text });
    if (this.senderId) {
      body.set('from', this.senderId);
    }

    const endpoint = this.username === 'sandbox' ? AfricasTalkingSmsDriver.SANDBOX : AfricasTalkingSmsDriver.LIVE;
    const response = await this.fetcher(endpoint, {
      method: 'POST',
      headers: { apiKey: this.apiKey, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const result = (await response.json().catch(() => null)) as MessagingResponse | null;
    const recipient = result?.SMSMessageData?.Recipients?.[0];

    if (!response.ok || !recipient?.statusCode || !ACCEPTED.has(recipient.statusCode)) {
      throw new DeliveryError(
        `Africa's Talking refused the SMS (status ${response.status}, ${recipient?.status ?? 'no recipient'}).`,
      );
    }
  }
}
