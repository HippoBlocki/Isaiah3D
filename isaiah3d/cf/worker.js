// Cloudflare entry: the whole store runs inside one Durable Object that owns the SQLite database.
import { DurableObject } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';
import indexHtml from '../public/index.html';

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    globalThis.__CF = { sql: ctx.storage.sql, storage: ctx.storage };
    globalThis.__INDEX = indexHtml;

    // Keep startup inside the DO's initialization barrier so no request can
    // reach the HTTP bridge before Express has finished listening.
    this.ready = ctx.blockConcurrencyWhile(async () => {
      const mod = await import('../server.js');
      const app = mod.default || mod;
      const server = app.listen(3000);

      await new Promise((resolve, reject) => {
        if (server.listening) return resolve();
        server.once('listening', resolve);
        server.once('error', reject);
      });

      // Bind the bridge to this exact server rather than a shared port/global.
      this.handleHttp = httpServerHandler(server);
    });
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
