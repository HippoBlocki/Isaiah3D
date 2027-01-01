// Cloudflare entry: one named Durable Object owns the store's SQLite database and HTTP app.
import { DurableObject } from 'cloudflare:workers';
import { handleAsNodeRequest } from 'cloudflare:node';
import { AsyncLocalStorage } from 'node:async_hooks';
import indexHtml from '../public/index.html';

// A Node listener is isolate-wide, while Durable Object storage handles are
// execution-context-specific. Keep the active storage in AsyncLocalStorage so
// every request/alarm uses the storage context that actually invoked it.
const storageContext = new AsyncLocalStorage();
const requireStorage = () => {
  const storage = storageContext.getStore();
  if (!storage) throw new Error('Isaiah 3D database access occurred outside its Durable Object context.');
  return storage;
};
const cfBridge = {
  sql: {
    exec(...args) {
      return requireStorage().sql.exec(...args);
    },
  },
  get storage() {
    return requireStorage();
  },
};

// The Node-compatible HTTP listener belongs to the Worker isolate. Reuse its
// startup, but never reuse a raw ctx.storage.sql handle from an older request.
let sharedStartup = null;

function startServerOnce(ctx) {
  if (!sharedStartup) {
    globalThis.__CF = cfBridge;
    globalThis.__INDEX = indexHtml;

    sharedStartup = storageContext.run(ctx.storage, async () => {
      const mod = await import('../server.js');
      const app = mod.default || mod;

      await new Promise((resolve, reject) => {
        const server = app.listen(3000);
        const timer = setTimeout(() => {
          const error = new Error('Isaiah 3D HTTP listener did not become ready within 10 seconds.');
          server.close(() => {});
          reject(error);
        }, 10000);
        server.once('listening', () => {
          clearTimeout(timer);
          resolve(server);
        });
        server.once('error', (error) => {
          clearTimeout(timer);
          server.close(() => {});
          reject(error);
        });
      });

      return app;
    }).catch((error) => {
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
    this.isPrimary = ctx.id.name === 'main';
    this.startupError = null;
    globalThis.__ASSETS = env.ASSETS;

    // Only the named "main" object owns the store. Old/unnamed objects can
    // still have historical alarms, but must not initialize or use the app.
    if (!this.isPrimary) {
      this.ready = Promise.resolve();
      return;
    }

    this.ready = startServerOnce(ctx).then((app) => {
      this.app = app;
    }).catch((error) => {
      this.startupError = error;
      console.error('Isaiah 3D startup failed:', error?.stack || error);
    });

    ctx.blockConcurrencyWhile(async () => {
      await this.ready;
      if (!this.startupError && await ctx.storage.getAlarm() === null) {
        await ctx.storage.setAlarm(Date.now() + 10 * 60 * 1000);
      }
    });
  }

  async alarm() {
    if (!this.isPrimary) return;
    try {
      await this.ready;
      await storageContext.run(this.ctx.storage, async () => {
        await this.app?.locals?.runScheduledChecks?.();
      });
    } catch (error) {
      console.error('Isaiah 3D scheduled check failed:', error?.stack || error);
    } finally {
      // Durable Object alarms are one-shot; schedule the next check explicitly.
      await this.ctx.storage.setAlarm(Date.now() + 10 * 60 * 1000);
    }
  }

  async fetch(request) {
    // Keep generated sitemap, canonical, QR, and email links on the public host
    // that received this request instead of falling back to localhost in Workers.
    globalThis.__BASE_URL = new URL(request.url).origin;
    if (!this.isPrimary) {
      return Response.json({ error: 'Not found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    // A transient startup failure must not permanently strand this Durable Object
    // in a 503 state. startServerOnce clears its shared promise on failure, so a
    // later request can safely retry initialization in this same object.
    if (this.startupError) {
      this.startupError = null;
      this.ready = startServerOnce(this.ctx).then(async (app) => {
        this.app = app;
        try {
          if (await this.ctx.storage.getAlarm() === null) {
            await this.ctx.storage.setAlarm(Date.now() + 10 * 60 * 1000);
          }
        } catch (alarmError) {
          console.error('Isaiah 3D alarm scheduling after startup retry failed:', alarmError?.stack || alarmError);
        }
      }).catch((error) => {
        this.startupError = error;
        console.error('Isaiah 3D startup retry failed:', error?.stack || error);
      });
    }
    await this.ready;
    if (this.startupError) {
      return Response.json({
        error: 'Isaiah 3D server failed to start.',
        detail: String(this.startupError?.message || this.startupError).slice(0, 500)
      }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    try {
      return await storageContext.run(this.ctx.storage, () => handleAsNodeRequest(3000, request));
    } catch (error) {
      console.error('Isaiah 3D request failed:', error?.stack || error);
      return Response.json({ error: 'Isaiah 3D request failed.', detail: String(error?.message || error).slice(0, 500) }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    // The Express server builds the homepage dynamically (site settings, SEO,
    // product routes, and API responses), so those requests must reach the
    // Durable Object. Static frontend files are stored in the Workers Assets
    // binding and must be served directly by the Worker.
    const dynamicRoute =
      path === '/' ||
      path === '/sitemap.xml' ||
      path === '/robots.txt' ||
      path.startsWith('/api/') ||
      path.startsWith('/uploads/') ||
      path.startsWith('/p/');

    if (!dynamicRoute && env.ASSETS) {
      const retryable = request.method === 'GET' || request.method === 'HEAD';
      let assetResponse;
      try {
        assetResponse = await env.ASSETS.fetch(request);
      } catch (error) {
        if (!retryable || request.signal.aborted) throw error;
        console.error('Isaiah 3D asset request failed; retrying once:', error?.message || error);
        try {
          assetResponse = await env.ASSETS.fetch(request);
        } catch (retryError) {
          console.error('Isaiah 3D asset retry failed:', retryError?.message || retryError);
          return new Response('Isaiah 3D assets are temporarily unavailable. Please reload the page.', {
            status: 503,
            headers: {
              'Content-Type': 'text/plain; charset=utf-8',
              'Cache-Control': 'no-store',
              'Retry-After': '5',
            },
          });
        }
      }
      if (retryable && assetResponse.status >= 500) {
        try {
          const retryResponse = await env.ASSETS.fetch(request);
          if (retryResponse.status < 500) assetResponse = retryResponse;
        } catch (retryError) {
          console.error('Isaiah 3D asset response retry failed:', retryError?.message || retryError);
        }
      }
      // A missing static file must remain a real 404. Passing it to Express
      // would let the SPA catch-all return index.html for a missing JS/CSS file,
      // hiding the broken asset and causing confusing browser parse failures.
      return assetResponse;
    }

    const storeResponse = await env.STORE.get(env.STORE.idFromName('main')).fetch(request);
    if (path === '/' && (request.method === 'GET' || request.method === 'HEAD') && storeResponse.status >= 500 && env.ASSETS) {
      try {
        const fallbackRequest = new Request(new URL('/index.html', request.url), {
          method: request.method,
          headers: request.headers,
        });
        const fallback = await env.ASSETS.fetch(fallbackRequest);
        if (fallback.ok) {
          const headers = new Headers(fallback.headers);
          headers.set('Cache-Control', 'no-store');
          headers.set('X-Isaiah3D-Static-Fallback', '1');
          return new Response(fallback.body, { status: 503, statusText: 'Store temporarily unavailable', headers });
        }
      } catch (error) {
        console.error('Isaiah 3D static homepage fallback failed:', error?.message || error);
      }
    }
    return storeResponse;
  },
};
