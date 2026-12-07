// One match: owns the sim (or a network replica), input, and turns
// simulation events into sound, particles and screen shake.

import { audio } from '../audio/audio';
import { t } from '../i18n';
import type { NetClient, NetMsg } from '../net/online';
import { safeRemoteNickname } from '../nickname';
import { TEAM, FEET, type Labels, type Renderer } from '../render/renderer';
import { Bot, type BotLevel } from './bot';
import { FIELD_L, FIELD_R, LANES, Sim, laneY, dirOf, type Side, type SimEvent } from './sim';
import { UNIT_DEFS } from './units';
import { decodeView, encodeView, viewOf, type ViewState } from './view';

export type Mode = 'bot' | 'local' | 'host' | 'guest' | 'demo';

export interface GameOpts {
  mode: Mode;
  botLevel?: BotLevel;
  net?: NetClient;
  onOver?: (winner: Side, view: ViewState) => void;
  /** Network messages the match itself does not use (peer left, errors). */
  onNetOther?: (m: NetMsg) => void;
  /** Player nicknames by side; the bot keeps its own label. */
  names?: [string?, string?];
}

const BIG_WORDS = {
  en: ['BONK!', 'WHAM!', 'BOING!', 'THUD!', 'SMOOSH!'],
  id: ['DUAK!', 'BRUK!', 'BOING!', 'GEDEBUK!', 'PLAK!'],
};

export class Game {
  sim: Sim | null = null;
  view: ViewState;
  cursors: [number, number] = [2, 2];
  state: 'countdown' | 'play' | 'paused' | 'over' = 'countdown';
  private countdown = 3.2;
  private lastCount = 4;
  private bots: Bot[] = [];
  private hitstop = 0;
  private slowmo = 0;
  private netEvents: SimEvent[] = [];
  private sendTimer = 0;
  private overTimer = -1;
  rematchVotes = new Set<'me' | 'them'>();
  labels: Labels;
  /** While true the pre-match countdown waits (first-match tutorial is open). */
  hold = false;
  /** Local sides that still get the "drag a critter onto a lane" hint. */
  hintSides = new Set<Side>();

  constructor(
    public r: Renderer,
    public opts: GameOpts,
  ) {
    const mode = opts.mode;
    r.mirror = mode === 'guest';
    if (mode !== 'guest') this.sim = new Sim(Date.now() ^ (Math.random() * 1e9));
    this.view = this.sim ? viewOf(this.sim) : emptyView();
    if (mode === 'bot') this.bots = [new Bot(1, opts.botLevel ?? 'normal')];
    if (mode === 'demo') this.bots = [new Bot(0, 'hard'), new Bot(1, 'hard')];
    const names: Record<Mode, [string, string]> = {
      bot: [t('you'), t('bot')],
      local: [t('p1'), t('p2')],
      host: [t('you'), t('rival')],
      guest: [t('rival'), t('you')],
      demo: [t('bot'), t('bot')],
    };
    const local: Record<Mode, [boolean, boolean]> = {
      bot: [true, false],
      local: [true, true],
      host: [true, false],
      guest: [false, true],
      demo: [false, false],
    };
    const touchOnly = matchMedia('(hover: none)').matches;
    const p1Keys = touchOnly ? null : ['1', '2', '3', '4'];
    const p2Keys = touchOnly ? null : ['7', '8', '9', '0'];
    this.labels = {
      names: [opts.names?.[0] ?? names[mode][0], opts.names?.[1] ?? names[mode][1]],
      local: local[mode],
      keys: mode === 'local' ? [p1Keys, p2Keys] : mode === 'guest' ? [null, p1Keys] : mode === 'demo' ? [null, null] : [p1Keys, null],
    };
    if (mode === 'demo') {
      this.state = 'play';
      this.countdown = 0;
    }
    if (opts.net) this.wireNet(opts.net);
    if (mode !== 'demo' && !localStorage.getItem('hh.hintsDone')) {
      for (const side of [0, 1] as Side[]) if (this.labels.local[side]) this.hintSides.add(side);
    }
  }

  get isDemo() {
    return this.opts.mode === 'demo';
  }

  /** The side the local (single) player controls; for local 2P use per-player input. */
  get mySide(): Side {
    return this.opts.mode === 'guest' ? 1 : 0;
  }

  // ---------------- input ----------------
  selectLane(side: Side, lane: number) {
    if (!this.labels.local[side]) return;
    const l = Math.max(0, Math.min(LANES - 1, lane));
    if (l !== this.cursors[side]) {
      this.cursors[side] = l;
      if (!this.isDemo) audio.click();
    }
  }
  moveLane(side: Side, d: number) {
    this.selectLane(side, this.cursors[side] + d);
  }

  playCard(side: Side, slot: number, lane = this.cursors[side]) {
    if (!this.labels.local[side] || this.state !== 'play') return;
    this.cursors[side] = lane;
    if (this.opts.mode === 'guest') {
      const p = this.view.players[side];
      const type = p.hand[slot];
      if (!type || p.energy < UNIT_DEFS[type].cost) {
        audio.denied();
        return;
      }
      this.opts.net?.send({ t: 'play', slot, lane });
      this.r.popCard(side, slot);
      this.clearHint(side);
      return;
    }
    if (this.sim?.play(side, slot, lane)) {
      this.r.popCard(side, slot);
      this.clearHint(side);
    }
  }

  private clearHint(side: Side) {
    if (!this.hintSides.delete(side)) return;
    if (this.hintSides.size === 0) localStorage.setItem('hh.hintsDone', '1');
  }

  pause() {
    if (this.state === 'play' && !this.opts.net && !this.isDemo) this.state = 'paused';
  }
  resume() {
    if (this.state === 'paused') this.state = 'play';
  }

  // ---------------- network ----------------
  private wireNet(net: NetClient) {
    net.onMessage = (m) => {
      if (m.t === 'hello') {
        // The other player's nickname (cleaned; rude or empty names fall back).
        const remote: Side = this.opts.mode === 'host' ? 1 : 0;
        this.labels.names[remote] = safeRemoteNickname(m.name, t('rival'));
        return;
      }
      if (this.opts.mode === 'host') {
        if (m.t === 'play' && this.state === 'play' && this.sim) {
          if (this.sim.play(1, m.slot, m.lane)) this.r.popCard(1, m.slot);
        }
        if (m.t === 'rematch') this.vote('them');
        if (m.t !== 'play' && m.t !== 'rematch') this.opts.onNetOther?.(m);
      } else {
        if (m.t === 's') {
          this.applySnapshot(decodeView(m.s));
          for (const e of m.e) this.onEvent(e);
        }
        if (m.t === 'start') this.restartLocal();
        if (m.t === 'rematch') this.vote('them');
        if (m.t !== 's' && m.t !== 'start' && m.t !== 'rematch') this.opts.onNetOther?.(m);
      }
    };
  }

  vote(who: 'me' | 'them') {
    this.rematchVotes.add(who);
    if (who === 'me') this.opts.net?.send({ t: 'rematch' });
    if (this.opts.mode === 'host' && this.rematchVotes.has('me') && this.rematchVotes.has('them')) {
      this.opts.net?.send({ t: 'start', at: Date.now() });
      this.restartLocal();
    }
  }

  /** Begin (or restart) a match with a fresh sim and a countdown. */
  restartLocal() {
    if (this.opts.mode !== 'guest') this.sim = new Sim(Date.now() ^ (Math.random() * 1e9));
    this.view = this.sim ? viewOf(this.sim) : emptyView();
    this.state = 'countdown';
    this.countdown = 3.2;
    this.lastCount = 4;
    this.overTimer = -1;
    this.rematchVotes.clear();
    this.r.fx.flyers = [];
    for (const b of this.bots) b.reset();
    audio.playMusic('battle');
  }

  private applySnapshot(v: ViewState) {
    // Smooth unit positions toward the authoritative ones.
    const prev = new Map(this.view.units.map((u) => [u.id, u]));
    for (const u of v.units) {
      const p = prev.get(u.id);
      if (p && Math.abs(p.x - u.x) < 160) {
        (u as { targetX?: number }).targetX = u.x;
        u.x = p.x;
      }
    }
    this.view = v;
  }

  // ---------------- frame ----------------
  update(realDt: number) {
    const dt = Math.min(realDt, 1 / 20);
    let scale = 1;
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      scale = 0.04;
    } else if (this.slowmo > 0) {
      this.slowmo -= dt;
      scale = 0.3;
    }
    const sdt = dt * scale;

    if (this.state === 'countdown' && !this.hold) {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown - 0.2);
      if (n !== this.lastCount && n >= 0) {
        this.lastCount = n;
        if (n > 0) {
          this.r.fx.banner(String(n), '#fff', n === 3 ? t('ready') : undefined, 150, 0.8);
          audio.countdown(false);
        } else {
          this.r.fx.banner(t('go'), '#ffbe0b', undefined, 170, 0.9);
          audio.countdown(true);
          audio.whistle();
          this.r.fx.shake(0.3);
          this.r.fx.burst('confetti', 800, 380, 50, { speed: 600, up: 200, size: 12 });
        }
      }
      if (this.countdown <= 0) this.state = 'play';
    }

    if (this.state === 'play' && this.sim) {
      for (const b of this.bots) b.update(this.sim, sdt);
      this.sim.step(sdt);
      const events = this.sim.takeEvents();
      for (const e of events) this.onEvent(e);
      this.view = viewOf(this.sim);
      if (this.opts.mode === 'host') {
        this.netEvents.push(...events.filter((e) => e.type !== 'denied' || e.side === 1));
        this.sendTimer -= dt;
        if (this.sendTimer <= 0 || this.sim.over) {
          this.sendTimer = 1 / 15;
          this.opts.net?.send({ t: 's', s: encodeView(this.view), e: this.netEvents });
          this.netEvents = [];
        }
      }
    } else if (this.opts.mode === 'guest') {
      // ease units toward the latest snapshot
      for (const u of this.view.units) {
        const tx = (u as { targetX?: number }).targetX;
        if (tx !== undefined) u.x += (tx - u.x) * Math.min(1, dt * 14);
      }
      if (this.state === 'play' && this.view.over && this.overTimer < 0) {
        // the host's 'over' event normally arrives first; this is a fallback
        this.state = 'over';
        this.overTimer = 2.2;
      }
    }

    if (this.overTimer > 0) {
      this.overTimer -= dt;
      if (this.overTimer <= 0 && this.view.winner !== null) this.opts.onOver?.(this.view.winner, this.view);
    }

    this.r.update(sdt + (dt - sdt) * 0.3);
  }

  draw() {
    this.r.hints = this.state === 'play' ? [...this.hintSides] : [];
    this.r.hintText = t('hintDrag');
    this.r.draw(this.view, this.labels, this.cursors, this.state !== 'play');
  }

  // ---------------- juice ----------------
  private gateX(side: Side) {
    // gate the unit of `side` breaks INTO (the enemy gate), in screen space
    return this.r.sx(side === 0 ? FIELD_R : FIELD_L);
  }

  onEvent(e: SimEvent) {
    const fx = this.r.fx;
    const quiet = this.isDemo;
    const words = BIG_WORDS[document.documentElement.lang === 'id' ? 'id' : 'en'];
    switch (e.type) {
      case 'spawn': {
        const x = this.r.sx(e.x);
        const y = laneY(e.lane) + FEET;
        fx.burst('dust', x, y, 8, { speed: 120, size: 10 });
        if (!quiet) {
          audio.spawn();
          audio.critter(e.unit);
        }
        break;
      }
      case 'clash': {
        const x = this.r.sx(e.x);
        const y = laneY(e.lane);
        const big = e.power >= 7;
        fx.burst('star', x, y - 10, big ? 8 : 4, { speed: 320, up: 120, size: 10 });
        fx.burst('dust', x, y + FEET, 10, { speed: 160, size: 12 });
        fx.burst('fluff', x, y - 10, big ? 14 : 6, { speed: 260, up: 80, size: 7, color: '#fff8ee' });
        fx.burst('ring', x, y, 1, { speed: 0, color: '#fff', size: big ? 12 : 7 });
        fx.shake(0.12 + Math.min(0.35, e.power * 0.03));
        this.r.bump(e.lane, e.x);
        if (big) {
          this.hitstop = 0.09;
          fx.text(words[Math.floor(Math.random() * words.length)], x, y - 70, '#ffbe0b', 48);
        }
        if (!quiet) audio.clash(e.power);
        break;
      }
      case 'skill':
        this.onSkill(e, quiet);
        break;
      case 'spitHit': {
        const x = this.r.sx(e.x);
        fx.burst('splat', x, laneY(e.lane) - 20, 12, { speed: 220, color: '#9be37f', size: 6, up: 60 });
        fx.text('PTUI!', x, laneY(e.lane) - 70, '#9be37f', 36);
        if (!quiet) audio.splat();
        break;
      }
      case 'score': {
        const gx = this.gateX(e.side);
        const y = laneY(e.lane);
        const victim: Side = e.side === 0 ? 1 : 0;
        this.r.hitBarn(victim);
        fx.burst('confetti', gx, y, 26, { speed: 520, up: 260, size: 11 });
        fx.burst('spark', gx, y, 12, { speed: 480, color: '#a0522d', size: 9 });
        fx.text(`-${e.dmg}`, gx, y - 50, '#ef476f', 56);
        fx.fly({
          type: e.unit,
          team: TEAM[e.side],
          x: gx,
          y: y + FEET - 30,
          vx: dirOf(e.side) * (this.r.mirror ? -1 : 1) * 160,
          vy: -900,
          rot: 0,
          vr: 9,
          scale: 0.9,
          facing: dirOf(e.side) * (this.r.mirror ? -1 : 1),
        });
        fx.shake(0.45);
        fx.flashScreen(0.25, TEAM[e.side]);
        if (e.combo >= 2) {
          fx.banner(`${t('combo')} x${e.combo}!`, e.combo >= 4 ? '#ff006e' : '#ffbe0b', undefined, 90 + Math.min(4, e.combo) * 8, 1.3);
          this.slowmo = 0.35 + Math.min(0.5, e.combo * 0.1);
        } else {
          fx.text(t('break'), gx + (this.r.sx(800) - gx) * 0.25, y - 100, '#fff', 44);
        }
        if (!quiet) {
          audio.bonk(e.combo);
          audio.critter(e.unit, 'win');
        }
        break;
      }
      case 'boot': {
        const x = this.r.sx(e.side === 0 ? FIELD_L : FIELD_R);
        const y = laneY(e.lane);
        const back = -dirOf(e.side) * (this.r.mirror ? -1 : 1);
        fx.fly({ type: e.unit, team: TEAM[e.side], x, y: y + FEET - 30, vx: back * 260, vy: -1000, rot: 0, vr: -12 * back, scale: 0.9, facing: -back });
        fx.burst('fluff', x, y, 12, { speed: 260, up: 160, size: 8 });
        fx.text(t('booted'), x + back * -90, y - 70, '#8fd8ff', 38);
        fx.shake(0.2);
        if (!quiet) {
          audio.boot();
          audio.critter(e.unit, 'hurt');
        }
        break;
      }
      case 'denied':
        if (!quiet && this.labels.local[e.side]) audio.denied();
        break;
      case 'frenzy':
        if (quiet) break;
        fx.banner(t('frenzy'), '#ff5400', undefined, 84, 2);
        audio.whistle();
        audio.frenzyMusic();
        fx.shake(0.3);
        break;
      case 'suddenDeath':
        if (quiet) break;
        fx.banner(t('suddenDeath').split('!')[0] + '!', '#ef476f', t('suddenDeath').split('!').slice(1).join('!').trim(), 96, 2.4);
        audio.whistle();
        break;
      case 'over': {
        if (quiet) {
          // demo mode: just start another round
          this.restartLocal();
          this.state = 'play';
          break;
        }
        this.state = 'over';
        this.overTimer = 2.6;
        this.slowmo = 1.2;
        this.view.over = true;
        this.view.winner = e.winner;
        const anyLocal = this.labels.local[0] !== this.labels.local[1];
        const iWon = anyLocal ? this.labels.local[e.winner] : true;
        const title = anyLocal ? (iWon ? t('youWin') : t('youLose')) : `${this.labels.names[e.winner]} ${t('wins')}`;
        fx.banner(title, iWon ? '#ffbe0b' : '#8fd8ff', undefined, 120, 2.6);
        fx.burst('confetti', 800, 300, 120, { speed: 900, up: 300, size: 14 });
        fx.shake(0.8);
        fx.flashScreen(0.6);
        audio.fanfare(iWon);
        break;
      }
    }
  }

  private onSkill(e: Extract<SimEvent, { type: 'skill' }>, quiet: boolean) {
    const fx = this.r.fx;
    const x = this.r.sx(e.x);
    const y = laneY(e.lane);
    const id = document.documentElement.lang === 'id';
    switch (e.skill) {
      case 'headbutt':
        fx.burst('star', x, y - 20, 10, { speed: 420, up: 150, size: 11 });
        fx.burst('ring', x, y - 10, 1, { speed: 0, color: '#ffbe0b', size: 10 });
        fx.text(id ? 'SERUDUK!' : 'HEADBUTT!', x, y - 80, '#ffbe0b', 46);
        fx.shake(0.35);
        this.hitstop = 0.1;
        this.r.bump(e.lane, e.x, 200);
        if (!quiet) {
          audio.headbutt();
          audio.critter('goat');
        }
        break;
      case 'kaboom':
        fx.burst('smoke', x, y, 16, { speed: 180, size: 22 });
        fx.burst('spark', x, y, 26, { speed: 700, size: 12 });
        fx.burst('confetti', x, y, 30, { speed: 600, up: 250, size: 11 });
        fx.burst('fluff', x, y, 10, { speed: 400, color: '#ff9ec4', size: 9 });
        fx.burst('ring', x, y, 2, { speed: 0, color: '#ff5400', size: 18 });
        fx.text(id ? 'DUARR!' : 'KABOOM!', x, y - 90, '#ff5400', 64);
        fx.fly({ type: 'pig', team: TEAM[e.side], x, y: y + FEET - 30, vx: (Math.random() - 0.5) * 300, vy: -1300, rot: 0, vr: 16, scale: 0.9, facing: 1 });
        fx.shake(0.85);
        fx.flashScreen(0.5, '#ffd60a');
        this.hitstop = 0.14;
        this.r.bump(e.lane, e.x, 260);
        if (!quiet) {
          audio.explosion();
          audio.critter('pig', 'hurt');
        }
        break;
      case 'stomp':
        fx.burst('dust', x, y + FEET, 30, { speed: 420, size: 16, spread: 1.6 });
        fx.burst('ring', x, y + FEET, 2, { speed: 0, color: '#c4a06e', size: 22 });
        fx.text(id ? 'HENTAK!' : 'STOMP!', x, y - 100, '#fff', 60);
        fx.shake(0.75);
        this.hitstop = 0.12;
        this.slowmo = 0.3;
        this.r.bump(e.lane, e.x, 300);
        if (!quiet) {
          audio.stomp();
          audio.critter('cow');
        }
        break;
      case 'puff':
        fx.burst('fluff', x, y - 20, 22, { speed: 320, up: 60, size: 10, color: '#fff8ee' });
        fx.text(id ? 'MENGEMBANG!' : 'FLUFF UP!', x, y - 90, '#ffb3c7', 40);
        if (!quiet) {
          audio.puff();
          audio.critter('lamb', 'hurt');
        }
        break;
      case 'dash':
        fx.burst('smoke', x, y, 10, { speed: 120, size: 16 });
        fx.burst('feather', x, y - 10, 8, { speed: 260, up: 80, color: '#5fd3f3', size: 8 });
        fx.text('POOF!', x, y - 80, '#5fd3f3', 44);
        if (!quiet) {
          audio.dash();
          audio.critter('duck');
        }
        break;
      case 'spit':
        if (!quiet) {
          audio.spit();
          audio.critter('llama');
        }
        break;
      case 'brood':
        break;
    }
  }
}

function emptyView(): ViewState {
  const p = { hp: 20, energy: 0, hand: [], next: 'lamb' as const, combo: 0, sent: 0, breaks: 0 };
  return {
    units: [],
    projectiles: [],
    players: [{ ...p, hand: [] }, { ...p, hand: [] }],
    time: 150,
    frenzy: false,
    suddenDeath: false,
    over: false,
    winner: null,
  };
}

