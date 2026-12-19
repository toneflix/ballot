import { ApiProxy, type ProxyEnv } from './api-proxy';

interface SpaEnv extends ProxyEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

/** SPA deployment: assets serve every path except /api, which goes to the API Worker. */
export default {
  fetch(request: Request, env: SpaEnv) {
    const api = new ApiProxy(env);

    return api.handles(request) ? api.forward(request) : env.ASSETS.fetch(request);
  },
};
