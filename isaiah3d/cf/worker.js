// Cloudflare entry: one Durable Object owns the store's SQLite database and HTTP app.
import { DurableObject } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';
import indexHtml from '../public/index.html';

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    globalThis.__CF = { sql: ctx.storage.sql, storage: ctx.storage };
    globalThis.__INDEX = indexHtml;

    // Keep the real initialization promise separately. blockConcurrencyWhile()
    // establishes the DO startup barrier but does not return that promise.
    this.ready = (async () => {
      const mod = await import('../server.js');
      const app = mod.default || mod;
      app.listen(3000);
      this.handleHttp = httpServerHandler({ port: 3000 });
    })();

    ctx.blockConcurrencyWhile(() => this.ready);
  }

  async fetch(request) {
    await this.ready;
    return this.handleHttp(request, this.env, this.ctx);
  }
}

export default {
  fetch(request, env) {
    return env.STORE.get(env.STORE.idFromName('main')).fetch(request);
  },
};
