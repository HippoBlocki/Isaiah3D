// Cloudflare entry: a Durable Object owns the store's SQLite database and HTTP app.
import { DurableObject } from 'cloudflare:workers';
import { handleAsNodeRequest } from 'cloudflare:node';
import indexHtml from '../public/index.html';

// The Node-compatible HTTP listener belongs to the Worker isolate, not to an
// individual Durable Object instance. Reuse one startup promise so a DO
// reconstruction cannot attempt to bind the same port a second time.
let sharedStartup = null;

function startServerOnce(ctx) {
  if (!sharedStartup) {
    sharedStartup = (async () => {
      globalThis.__CF = { sql: ctx.storage.sql, storage: ctx.storage };
      globalThis.__INDEX = indexHtml;

      const mod = await import('../server.js');
      const app = mod.default || mod;

      await new Promise((resolve, reject) => {
        const server = app.listen(3000, () => resolve(server));
        server.once('error', reject);
      });

      return app;
    })().catch((error) => {
      // Allow a later attempt if startup failed for a transient reason.
      sharedStartup = null;
      throw error;
    });
  }
  return sharedStartup;
}

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.startupError = null;
    this.ready = startServerOnce(ctx).then((app) => {
      this.app = app;
    }).catch((error) => {
      this.startupError = error;
      console.error('Isaiah 3D startup failed:', error?.stack || error);
    });

    ctx.blockConcurrencyWhile(async () => {
      await this.ready;
      if (await ctx.storage.getAlarm() === null) {
        await ctx.storage.setAlarm(Date.now() + 10 * 60 * 1000);
      }
    });
  }

  async alarm() {
    try {
      await this.ready;
      this.app?.locals?.runScheduledChecks?.();
    } catch (error) {
      console.error('Isaiah 3D scheduled check failed:', error?.stack || error);
    } finally {
      // Durable Object alarms are one-shot; schedule the next check explicitly.
      await this.ctx.storage.setAlarm(Date.now() + 10 * 60 * 1000);
    }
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
      return await handleAsNodeRequest(3000, request);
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
