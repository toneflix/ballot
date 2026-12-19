import { createRequestHandler } from 'react-router';
import { ApiProxy, type ProxyEnv } from './api-proxy';

const handler = createRequestHandler(() => import('virtual:react-router/server-build'), import.meta.env.MODE);

/** Same headers the SPA build serves from public/_headers. */
const SECURITY_HEADERS = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

export default {
  async fetch(request: Request, env: ProxyEnv) {
    const api = new ApiProxy(env);

    if (api.handles(request)) {
      return api.forward(request);
    }

    const response = await handler(request);

    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      response.headers.set(name, value);
    }

    return response;
  },
};
