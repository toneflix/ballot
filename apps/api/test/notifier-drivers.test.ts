import {
  AfricasTalkingSmsDriver,
  KudismsSmsDriver,
  NotifierConfig,
  QueuedNotifier,
  ResendEmailDriver,
} from '@ballot/adapters-cloudflare';
import { describe, expect, it, vi } from 'vitest';

const sms = { to: '+2348030000001', text: '123456 is your code.', summary: '' };
const email = { to: 'ada@example.com', subject: 'Code', text: 'Your code', html: '<p>Your code</p>', summary: '' };

function fakeFetch(status: number, body: unknown) {
  return vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => Response.json(body, { status }));
}

describe('notification drivers', () => {
  it('sends email through Resend with the API key as a bearer token', async () => {
    const fetcher = fakeFetch(200, { id: 'email-1' });
    await new ResendEmailDriver('re_test', 'Toneflix Ballot <no-reply@ballot.test>', fetcher).send(email);

    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe(ResendEmailDriver.ENDPOINT);
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer re_test');
    expect(JSON.parse(String(init?.body))).toMatchObject({
      from: 'Toneflix Ballot <no-reply@ballot.test>',
      to: ['ada@example.com'],
    });

    await expect(new ResendEmailDriver('re_test', 'x', fakeFetch(422, {})).send(email)).rejects.toThrow('Resend');
  });

  it('sends SMS through Kudisms with the token in the body and no plus on the number', async () => {
    const fetcher = fakeFetch(200, { status: 'success', error_code: '000' });
    await new KudismsSmsDriver('kudi-token', 'OCHS2010', fetcher).send(sms);

    const body = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body));
    expect(body).toEqual({
      token: 'kudi-token',
      senderID: 'OCHS2010',
      recipients: '2348030000001',
      message: sms.text,
      gateway: '2',
    });

    await expect(
      new KudismsSmsDriver('bad', 'OCHS2010', fakeFetch(401, { status: 'error', error_code: '100' })).send(sms),
    ).rejects.toThrow('code 100');
  });

  it("sends SMS through Africa's Talking and treats a refused recipient as a failure", async () => {
    const accepted = fakeFetch(201, { SMSMessageData: { Recipients: [{ statusCode: 101, status: 'Success' }] } });
    await new AfricasTalkingSmsDriver('at-key', 'sandbox', '', accepted).send(sms);

    const [url, init] = accepted.mock.calls[0] ?? [];
    expect(url).toBe(AfricasTalkingSmsDriver.SANDBOX);
    expect(new Headers(init?.headers).get('apiKey')).toBe('at-key');
    expect(new URLSearchParams(String(init?.body)).get('to')).toBe('+2348030000001');

    const refused = fakeFetch(201, {
      SMSMessageData: { Recipients: [{ statusCode: 403, status: 'InvalidPhoneNumber' }] },
    });
    await expect(new AfricasTalkingSmsDriver('at-key', 'ochs', 'OCHS', refused).send(sms)).rejects.toThrow(
      'InvalidPhoneNumber',
    );
  });

  it('builds the configured drivers and refuses a provider without its key', () => {
    const base = { emailDriver: 'log', smsDriver: 'log', mode: 'inline', revealInLogs: false };

    expect(() => new NotifierConfig({ ...base, smsDriver: 'kudisms' }).delivering()).toThrow('SMS_API_KEY');
    expect(() => new NotifierConfig({ ...base, emailDriver: 'mailgun' }).delivering()).toThrow('Unknown EMAIL_DRIVER');

    const queue = { send: vi.fn(async () => { }) } as unknown as Queue<never>;
    expect(new NotifierConfig({ ...base, mode: 'queue' }).forRequests(queue)).toBeInstanceOf(QueuedNotifier);
  });

  it('retries only the queued messages that fail to deliver', async () => {
    const ok = { ack: vi.fn(), retry: vi.fn(), body: { kind: 'access_code', message: { channel: 'sms' } } };
    const failing = { ack: vi.fn(), retry: vi.fn(), body: { kind: 'access_code', message: { channel: 'email' } } };
    const notifier = {
      sendSignInLink: vi.fn(),
      sendNominationNotice: vi.fn(),
      sendAccessCode: vi.fn(async (message: { channel: string }) => {
        if (message.channel === 'email') throw new Error('provider down');
      }),
    };
    vi.spyOn(console, 'error').mockImplementation(() => { });

    await QueuedNotifier.deliver({ messages: [ok, failing] } as never, notifier);

    expect(ok.ack).toHaveBeenCalled();
    expect(failing.retry).toHaveBeenCalled();
    expect(failing.ack).not.toHaveBeenCalled();
  });
});
