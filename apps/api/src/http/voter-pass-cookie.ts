import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { AppEnv } from '../env';

const NAME = 'ballot_voter_pass';
const HEADER = 'X-Voter-Pass';

/**
 * A voter's pass lives in its own HttpOnly cookie, apart from admin sessions. Non-browser clients
 * send it in the X-Voter-Pass header instead.
 */
export const VoterPassCookie = {
  HEADER,

  read: (c: Context<AppEnv>) => c.req.header(HEADER) || getCookie(c, NAME),

  write(c: Context<AppEnv>, token: string, expiresAt: string) {
    setCookie(c, NAME, token, {
      httpOnly: true,
      secure: c.env.ENVIRONMENT !== 'development',
      sameSite: 'Strict',
      path: '/',
      expires: new Date(expiresAt),
    });
  },

  clear: (c: Context<AppEnv>) => deleteCookie(c, NAME, { path: '/' }),
};
