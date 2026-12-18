import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { AppEnv } from '../env';

const NAME = 'ballot_session';

/**
 * The session lives in an HttpOnly cookie so browser code never sees the token.
 * SameSite=Strict keeps other sites from sending it; the app and API must share a site.
 */
export const SessionCookie = {
  read: (c: Context<AppEnv>) => getCookie(c, NAME),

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
