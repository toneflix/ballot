import type { AccessCodeMessage, NominationNoticeMessage, SignInLinkMessage } from '@ballot/app';
import type { Email, Sms } from './drivers';

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char,
  );

/** Wraps plain paragraphs in a minimal, client-safe HTML email. */
function html(paragraphs: string[], action?: { label: string; url: string }): string {
  const body = paragraphs.map((text) => `<p style="margin:0 0 16px">${escapeHtml(text)}</p>`).join('');
  const button = action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="background:#C94210;color:#fff;padding:12px 20px;border-radius:12px;text-decoration:none;font-weight:600">${escapeHtml(action.label)}</a></p>`
    : '';

  return `<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#151515;background:#F6F6F5;padding:24px"><div style="max-width:520px;margin:auto;background:#fff;border-radius:16px;padding:28px">${body}${button}</div></body></html>`;
}

const minutesUntil = (iso: string) => Math.max(1, Math.round((new Date(iso).getTime() - Date.now()) / 60000));

/** The wording of every message Toneflix Ballot sends. */
export const MessageTemplates = {
  signInLink(message: SignInLinkMessage): Email {
    const lines = [
      `Hi ${message.name},`,
      'Use the button below to sign in to Toneflix Ballot. The link works once and expires in 15 minutes.',
      'If you did not ask to sign in, you can ignore this email.',
    ];

    return {
      to: message.to,
      subject: 'Sign in to Toneflix Ballot',
      text: `${lines.join('\n\n')}\n\n${message.url}`,
      html: html(lines, { label: 'Sign in', url: message.url }),
      summary: `sign-in link for ${message.to}: ${message.url}`,
    };
  },

  accessCodeEmail(message: AccessCodeMessage): Email {
    const lines = [
      `Hi ${message.name},`,
      `Your code for the ${message.electionTitle} (${message.workspaceName}) is ${message.code}.`,
      `It expires in ${minutesUntil(message.expiresAt)} minutes. Nobody from the election will ever ask you for it.`,
    ];

    return {
      to: message.to,
      subject: `${message.code} is your code for ${message.electionTitle}`,
      text: lines.join('\n\n'),
      html: html(lines),
      summary: `access code for ${message.to}: ${message.code}`,
    };
  },

  accessCodeSms(message: AccessCodeMessage): Sms {
    return {
      to: message.to,
      text: `${message.code} is your ${message.workspaceName} election code. It expires in ${minutesUntil(message.expiresAt)} min. Do not share it.`,
      summary: `access code for ${message.to}: ${message.code}`,
    };
  },

  nominationEmail(message: NominationNoticeMessage): Email {
    const lines = [
      `Hi ${message.name},`,
      `You have been nominated for ${message.officeTitle} in the ${message.electionTitle} (${message.workspaceName}).`,
      'Your nomination only counts once you accept it. You can add a photo and a short statement for voters.',
    ];

    return {
      to: message.to,
      subject: `You've been nominated for ${message.officeTitle}`,
      text: `${lines.join('\n\n')}\n\n${message.url}`,
      html: html(lines, { label: 'Accept or decline', url: message.url }),
      summary: `nomination notice for ${message.to}: ${message.url}`,
    };
  },

  nominationSms(message: NominationNoticeMessage): Sms {
    return {
      to: message.to,
      text: `You've been nominated for ${message.officeTitle} in the ${message.electionTitle}. Accept or decline: ${message.url}`,
      summary: `nomination notice for ${message.to}: ${message.url}`,
    };
  },
};
