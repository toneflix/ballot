interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

export interface ProxyEnv {
  /** Service binding to the ballot-api Worker. */
  API: Fetcher;
}

/** Serves the API at the app's own /api path, so the session cookie stays same-site on any domain. */
export class ApiProxy {
  constructor(private readonly env: ProxyEnv) {}

  handles(request: Request): boolean {
    const { pathname } = new URL(request.url);

    return pathname === '/api' || pathname.startsWith('/api/');
  }

  forward(request: Request): Promise<Response> {
    return this.env.API.fetch(request);
  }
}
