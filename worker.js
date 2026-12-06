// Cloudflare entry: the whole store runs inside one Durable Object that owns the SQLite database.
import { DurableObject } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';
import indexHtml from '../public/index.html';

let handler = null;
export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    globalThis.__CF = { sql: ctx.storage.sql, storage: ctx.storage };
    globalThis.__INDEX = indexHtml;
    ctx.blockConcurrencyWhile(async () => {
      const mod = await import('../server.js');
      const app = mod.default || mod;
      app.listen(3000);
      handler = httpServerHandler({ port: 3000 });
    });
  }
  fetch(request) { return handler.fetch(request, this.env, this.ctx); }
}
export default {
  fetch(request, env) { return env.STORE.get(env.STORE.idFromName('main')).fetch(request); },
};
