// Cloudflare Worker: serves the built game (static assets) and hosts online
// rooms. Each room is one Durable Object that relays messages between the
// host and the guest. It uses the WebSocket Hibernation API so idle rooms
// cost nothing, and SQLite-backed Durable Objects, which the free plan allows.

import { DurableObject } from 'cloudflare:workers';
import { renderIndex, robotsTxt, sitemapXml } from './seo';

export interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace<Room>;
}

type Role = 'host' | 'guest';
const CODE = /^[A-Z0-9]{4}$/;
const MAX_MSG = 64 * 1024;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const m = url.pathname.match(/^\/api\/room\/([A-Za-z0-9]+)\/?$/);
    if (m) {
      const code = m[1].toUpperCase();
      if (!CODE.test(code)) return new Response('bad room code', { status: 400 });
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      return stub.fetch(req);
    }
    if (url.pathname === '/api/health') {
      return Response.json({ ok: true });
    }
    if (url.pathname === '/robots.txt') {
      return new Response(robotsTxt(url.origin), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
    }
    if (url.pathname === '/sitemap.xml') {
      const lastmod = new Date().toISOString().slice(0, 10);
      return new Response(sitemapXml(url.origin, lastmod), { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
    }
    if ((url.pathname === '/' || url.pathname === '/index.html') && req.method === 'GET') {
      const asset = await env.ASSETS.fetch(new Request(new URL('/', url.origin), req));
      if (!asset.ok || !(asset.headers.get('content-type') ?? '').includes('text/html')) return asset;
      const lang = url.searchParams.get('lang') === 'id' ? 'id' : 'en';
      const html = renderIndex(await asset.text(), url.origin, lang);
      const headers = new Headers(asset.headers);
      headers.delete('content-length');
      headers.delete('etag');
      headers.set('cache-control', 'public, max-age=0, must-revalidate');
      headers.set('content-language', lang);
      return new Response(html, { status: 200, headers });
    }
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;

export class Room extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    const role = new URL(req.url).searchParams.get('role') as Role | null;
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    const reject = (code: 'full' | 'missing' | 'bad') => {
      this.ctx.acceptWebSocket(server, ['rejected']);
      server.send(JSON.stringify({ t: 'error', code }));
      server.close(4000, code);
      return new Response(null, { status: 101, webSocket: client });
    };

    if (role !== 'host' && role !== 'guest') return reject('bad');
    if (this.ctx.getWebSockets(role).length > 0) return reject('full');
    if (role === 'guest' && this.ctx.getWebSockets('host').length === 0) return reject('missing');

    this.ctx.acceptWebSocket(server, [role]);
    const other = this.ctx.getWebSockets(role === 'host' ? 'guest' : 'host');
    server.send(JSON.stringify({ t: 'joined', role, peer: other.length > 0 }));
    for (const ws of other) ws.send(JSON.stringify({ t: 'peer', present: true }));
    return new Response(null, { status: 101, webSocket: client });
  }

  private roleOf(ws: WebSocket): Role | null {
    const tags = this.ctx.getTags(ws);
    return tags.includes('host') ? 'host' : tags.includes('guest') ? 'guest' : null;
  }

  async webSocketMessage(ws: WebSocket, msg: string | ArrayBuffer) {
    const role = this.roleOf(ws);
    if (!role) return;
    const size = typeof msg === 'string' ? msg.length : msg.byteLength;
    if (size > MAX_MSG) return;
    // Pure relay: the host is authoritative, the server just forwards.
    for (const peer of this.ctx.getWebSockets(role === 'host' ? 'guest' : 'host')) {
      try {
        peer.send(msg);
      } catch {
        /* peer already gone */
      }
    }
  }

  async webSocketClose(ws: WebSocket, code: number) {
    const role = this.roleOf(ws);
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye');
    } catch {
      /* already closed */
    }
    if (!role) return;
    for (const peer of this.ctx.getWebSockets(role === 'host' ? 'guest' : 'host')) {
      try {
        if (role === 'host') {
          // The match cannot continue without its host.
          peer.send(JSON.stringify({ t: 'peer', present: false }));
          peer.close(1000, 'host left');
        } else {
          peer.send(JSON.stringify({ t: 'peer', present: false }));
        }
      } catch {
        /* ignore */
      }
    }
  }

  async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws, 1011);
  }
}
