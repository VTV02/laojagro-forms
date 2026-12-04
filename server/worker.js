import { env as workerEnv } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';
import { configureRuntimeEnv } from './db.js';
import { createApiApp } from './app.js';

configureRuntimeEnv(workerEnv);

const app = createApiApp({ lazyInit: true });
app.listen(3000);

const expressHandler = httpServerHandler({ port: 3000 });

export default {
  async fetch(request, env, ctx) {
    configureRuntimeEnv(env);
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return expressHandler.fetch(request, env, ctx);
    }
    if (env?.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not Found', { status: 404 });
  },
};
