import { DeliveryError, type Sms, type SmsDriver } from './drivers';

/** Sends SMS through Kudisms. Numbers go without the leading plus, for example 2348030000001. */
export class KudismsSmsDriver implements SmsDriver {
  static readonly ENDPOINT = 'https://my.kudisms.net/api/sms';

  constructor(
    private readonly token: string,
    private readonly senderId: string,
    private readonly fetcher: typeof fetch = (...args) => fetch(...args),
  ) {}

  async send(sms: Sms): Promise<void> {
    const response = await this.fetcher(KudismsSmsDriver.ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        token: this.token,
        senderID: this.senderId,
        recipients: sms.to.replace(/^\+/, ''),
        message: sms.text,
        gateway: '2',
      }),
    });
    const result = (await response.json().catch(() => null)) as { status?: string; error_code?: string } | null;

    if (!response.ok || result?.status !== 'success') {
      throw new DeliveryError(
        `Kudisms refused the SMS (status ${response.status}, code ${result?.error_code ?? 'none'}).`,
      );
    }
  }
}
