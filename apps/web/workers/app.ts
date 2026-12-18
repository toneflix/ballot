import { createRequestHandler } from 'react-router';

const handler = createRequestHandler(() => import('virtual:react-router/server-build'), import.meta.env.MODE);

/** Same headers the SPA build serves from public/_headers. */
const SECURITY_HEADERS = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

export default {
  async fetch(request: Request) {
    const response = await handler(request);

    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      response.headers.set(name, value);
    }

    return response;
  },
};
