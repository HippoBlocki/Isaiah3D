// Cloudflare entry: a Durable Object owns the store's SQLite database and HTTP app.
import { DurableObject } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';
import indexHtml from '../public/index.html';

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    globalThis.__CF = { sql: ctx.storage.sql, storage: ctx.storage };
    globalThis.__INDEX = indexHtml;

    this.startupError = null;
    this.ready = (async () => {
      const mod = await import('../server.js');
      const app = mod.default || mod;
      const server = app.listen(3000);
      // Passing the actual server uses Cloudflare's documented direct-server
      // integration and avoids a separate port registry lookup per request.
      this.handleHttp = httpServerHandler(server);
    })().catch((error) => {
      this.startupError = error;
      console.error('Isaiah 3D startup failed:', error?.stack || error);
    });

    ctx.blockConcurrencyWhile(() => this.ready);
  }

  async fetch(request) {
    await this.ready;
    if (this.startupError) {
      return Response.json({
        error: 'Isaiah 3D server failed to start.',
        detail: String(this.startupError?.message || this.startupError).slice(0, 500)
      }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    try {
      return await this.handleHttp(request);
    } catch (error) {
      console.error('Isaiah 3D request failed:', error?.stack || error);
      return Response.json({ error: 'Isaiah 3D request failed.', detail: String(error?.message || error).slice(0, 500) }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
    }
  }
}

export default {
  fetch(request, env) {
    return env.STORE.get(env.STORE.idFromName('main')).fetch(request);
  },
};
