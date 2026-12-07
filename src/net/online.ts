// Thin WebSocket client for the room relay (a Cloudflare Durable Object).
// The host runs the simulation; the guest sends card plays and renders snapshots.

import type { SimEvent } from '../game/sim';
import type { WireState } from '../game/view';

export type Role = 'host' | 'guest';

export type NetMsg =
  | { t: 'joined'; role: Role; peer: boolean }
  | { t: 'peer'; present: boolean }
  | { t: 'error'; code: 'full' | 'missing' | 'bad' }
  | { t: 'start'; at: number }
  | { t: 's'; s: WireState; e: SimEvent[] }
  | { t: 'play'; slot: number; lane: number }
  | { t: 'rematch' }
  | { t: 'hello'; name: string }
  | { t: 'ping'; n: number }
  | { t: 'pong'; n: number };

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function randomCode(): string {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

export function cleanCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
}

export class NetClient {
  private ws: WebSocket | null = null;
  onMessage: (m: NetMsg) => void = () => {};
  onClose: () => void = () => {};
  closedByUs = false;
  rtt = 0;
  private pingTimer: number | null = null;

  constructor(
    public code: string,
    public role: Role,
  ) {}

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${location.host}/api/room/${this.code}?role=${this.role}`);
      this.ws = ws;
      ws.onopen = () => {
        resolve();
        this.pingTimer = window.setInterval(() => this.send({ t: 'ping', n: performance.now() }), 3000);
      };
      ws.onerror = () => reject(new Error('ws error'));
      ws.onmessage = (ev) => {
        let m: NetMsg;
        try {
          m = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        if (m.t === 'ping') {
          this.send({ t: 'pong', n: m.n });
          return;
        }
        if (m.t === 'pong') {
          this.rtt = performance.now() - m.n;
          return;
        }
        this.onMessage(m);
      };
      ws.onclose = () => {
        if (this.pingTimer !== null) clearInterval(this.pingTimer);
        if (!this.closedByUs) this.onClose();
      };
    });
  }

  send(m: NetMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  close() {
    this.closedByUs = true;
    if (this.pingTimer !== null) clearInterval(this.pingTimer);
    this.ws?.close();
  }
}
