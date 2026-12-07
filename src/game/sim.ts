// Pure game simulation: no DOM, no audio. It runs on the local machine for
// solo / same-screen play and on the host for online play.

import { UNIT_DEFS, UNIT_TYPES, type SkillId, type UnitType } from './units';

export const WORLD_W = 1600;
export const WORLD_H = 900;
export const LANES = 5;
export const LANE_TOP = 150;
export const LANE_H = 144;
export const FIELD_L = 250;
export const FIELD_R = 1350;

export const MATCH_TIME = 150; // seconds
export const FRENZY_TIME = 30; // last N seconds: double energy + faster music
export const BASE_HP = 20;
export const MAX_ENERGY = 10;
export const START_ENERGY = 5;
export const ENERGY_REGEN = 0.85; // per second
export const HAND_SIZE = 4;
export const PUSH_SPEED = 62;
export const COMBO_WINDOW = 3; // seconds between breakthroughs to keep a combo

export type Side = 0 | 1;

export const laneY = (lane: number) => LANE_TOP + LANE_H * lane + LANE_H / 2;
export const dirOf = (side: Side) => (side === 0 ? 1 : -1);

export interface Unit {
  id: number;
  type: UnitType;
  side: Side;
  lane: number;
  x: number;
  r: number;
  weight: number;
  speed: number;
  kb: number; // knockback velocity (px/s, world direction)
  stunT: number;
  dizzyT: number;
  puffT: number;
  skillUsed: boolean;
  engaged: boolean;
  spitCd: number;
  age: number;
  vx: number; // last frame velocity, for animation
}

export interface Projectile {
  id: number;
  side: Side;
  lane: number;
  x: number;
  vx: number;
}

export interface PlayerState {
  hp: number;
  energy: number;
  hand: UnitType[];
  queue: UnitType[];
  combo: number;
  lastScoreT: number;
  sent: number;
  breaks: number;
}

export type SimEvent =
  | { type: 'spawn'; side: Side; lane: number; x: number; unit: UnitType }
  | { type: 'clash'; lane: number; x: number; power: number }
  | { type: 'skill'; skill: SkillId; side: Side; lane: number; x: number }
  | { type: 'score'; side: Side; lane: number; x: number; dmg: number; combo: number; unit: UnitType }
  | { type: 'boot'; side: Side; lane: number; x: number; unit: UnitType }
  | { type: 'spitHit'; lane: number; x: number }
  | { type: 'denied'; side: Side }
  | { type: 'frenzy' }
  | { type: 'suddenDeath' }
  | { type: 'over'; winner: Side };

interface PendingSpawn {
  t: number;
  side: Side;
  lane: number;
  type: UnitType;
}

/** Tiny deterministic PRNG so tests and replays are stable. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Sim {
  units: Unit[] = [];
  projectiles: Projectile[] = [];
  players: [PlayerState, PlayerState];
  time = MATCH_TIME;
  elapsed = 0;
  frenzy = false;
  suddenDeath = false;
  over = false;
  winner: Side | null = null;
  events: SimEvent[] = [];
  private nextId = 1;
  private pending: PendingSpawn[] = [];
  private rng: () => number;

  constructor(seed = Date.now()) {
    this.rng = mulberry32(seed);
    this.players = [this.makePlayer(), this.makePlayer()];
  }

  private makePlayer(): PlayerState {
    const deck = [...UNIT_TYPES];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    // Keep the very first hand friendly: never open with the heavy cow.
    const cowIdx = deck.indexOf('cow');
    if (cowIdx < HAND_SIZE) {
      [deck[cowIdx], deck[deck.length - 1]] = [deck[deck.length - 1], deck[cowIdx]];
    }
    return {
      hp: BASE_HP,
      energy: START_ENERGY,
      hand: deck.slice(0, HAND_SIZE),
      queue: deck.slice(HAND_SIZE),
      combo: 0,
      lastScoreT: -99,
      sent: 0,
      breaks: 0,
    };
  }

  /** Drain events produced since the last call. */
  takeEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  canPlay(side: Side, slot: number): boolean {
    const p = this.players[side];
    const type = p.hand[slot];
    return !this.over && !!type && p.energy >= UNIT_DEFS[type].cost;
  }

  /** Play a card from a player's hand into a lane. Returns false when it is not allowed. */
  play(side: Side, slot: number, lane: number): boolean {
    if (this.over || lane < 0 || lane >= LANES || slot < 0 || slot >= HAND_SIZE) return false;
    const p = this.players[side];
    const type = p.hand[slot];
    if (!type) return false;
    const def = UNIT_DEFS[type];
    if (p.energy < def.cost) {
      this.events.push({ type: 'denied', side });
      return false;
    }
    p.energy -= def.cost;
    p.sent++;
    // Cycle the hand: played card goes to the back of the queue.
    p.queue.push(type);
    p.hand[slot] = p.queue.shift()!;
    if (def.skill === 'brood') {
      for (let i = 0; i < 3; i++) this.pending.push({ t: i * 0.22, side, lane, type });
    } else {
      this.spawn(side, lane, type);
    }
    return true;
  }

  private spawn(side: Side, lane: number, type: UnitType) {
    const def = UNIT_DEFS[type];
    const x = side === 0 ? FIELD_L - def.radius : FIELD_R + def.radius;
    this.units.push({
      id: this.nextId++,
      type,
      side,
      lane,
      x,
      r: def.radius,
      weight: def.weight,
      speed: def.speed,
      kb: 0,
      stunT: 0,
      dizzyT: 0,
      puffT: 0,
      skillUsed: def.skill === 'brood',
      engaged: false,
      spitCd: 0.8,
      age: 0,
      vx: 0,
    });
    this.events.push({ type: 'spawn', side, lane, x, unit: type });
  }

  effectiveWeight(u: Unit): number {
    let w = u.weight;
    if (u.puffT > 0) w += 3;
    if (u.dizzyT > 0) w *= 0.5;
    if (u.stunT > 0) w *= 0.5;
    return w;
  }

  private desiredV(u: Unit): number {
    if (u.stunT > 0) return 0;
    return dirOf(u.side) * u.speed * (u.dizzyT > 0 ? 0.5 : 1);
  }

  step(dt: number) {
    if (this.over) return;
    this.elapsed += dt;

    // Clock, frenzy and sudden death.
    if (!this.suddenDeath) {
      this.time = Math.max(0, this.time - dt);
      if (!this.frenzy && this.time <= FRENZY_TIME) {
        this.frenzy = true;
        this.events.push({ type: 'frenzy' });
      }
      if (this.time <= 0) {
        const [a, b] = this.players;
        if (a.hp === b.hp) {
          this.suddenDeath = true;
          this.events.push({ type: 'suddenDeath' });
        } else {
          this.finish(a.hp > b.hp ? 0 : 1);
          return;
        }
      }
    }

    // Energy.
    const regen = ENERGY_REGEN * (this.frenzy ? 2 : 1) * dt;
    for (const p of this.players) p.energy = Math.min(MAX_ENERGY, p.energy + regen);

    // Delayed spawns (chick brood).
    for (const ps of this.pending) ps.t -= dt;
    const ready = this.pending.filter((p) => p.t <= 0);
    this.pending = this.pending.filter((p) => p.t > 0);
    for (const p of ready) this.spawn(p.side, p.lane, p.type);

    // Timers.
    for (const u of this.units) {
      u.age += dt;
      u.stunT = Math.max(0, u.stunT - dt);
      u.dizzyT = Math.max(0, u.dizzyT - dt);
      u.puffT = Math.max(0, u.puffT - dt);
    }

    this.updateSpitters(dt);
    this.updateProjectiles(dt);
    for (let lane = 0; lane < LANES; lane++) this.stepLane(lane, dt);
    this.resolveEnds();
  }

  private laneUnits(lane: number): Unit[] {
    return this.units.filter((u) => u.lane === lane).sort((a, b) => a.x - b.x);
  }

  private stepLane(lane: number, dt: number) {
    const us = this.laneUnits(lane);
    if (us.length === 0) return;

    // 1. Group touching units.
    const groups: Unit[][] = [];
    let cur: Unit[] = [us[0]];
    for (let i = 1; i < us.length; i++) {
      const a = us[i - 1];
      const b = us[i];
      if (b.x - b.r <= a.x + a.r + 1.5) cur.push(b);
      else {
        groups.push(cur);
        cur = [b];
      }
    }
    groups.push(cur);

    // 2. Velocities. Mixed groups push as one body; solo groups walk.
    const vel = new Map<Unit, number>();
    for (const g of groups) {
      const hasL = g.some((u) => u.side === 0);
      const hasR = g.some((u) => u.side === 1);
      if (hasL && hasR) {
        this.handleContact(g, lane);
        let f0 = 0;
        let f1 = 0;
        for (const u of g) {
          if (u.side === 0) f0 += this.effectiveWeight(u);
          else f1 += this.effectiveWeight(u);
        }
        const v = (PUSH_SPEED * (f0 - f1)) / Math.max(1, f0 + f1);
        // Losing lambs puff up once.
        for (const u of g) {
          if (u.type === 'lamb' && !u.skillUsed && dirOf(u.side) * v < -5) {
            u.skillUsed = true;
            u.puffT = 2.5;
            this.events.push({ type: 'skill', skill: 'puff', side: u.side, lane, x: u.x });
          }
        }
        for (const u of g) vel.set(u, v);
      } else {
        for (const u of g) {
          vel.set(u, this.desiredV(u));
          u.engaged = false;
        }
      }
    }

    // 3. Move.
    for (const u of us) {
      if (!this.units.includes(u)) continue; // removed by a skill (kaboom)
      const v = vel.get(u) ?? 0;
      u.x += (v + u.kb) * dt;
      u.vx = v + u.kb;
      u.kb *= Math.exp(-5 * dt);
      if (Math.abs(u.kb) < 2) u.kb = 0;
    }

    // 4. Resolve overlaps, keeping the sorted order.
    const alive = us.filter((u) => this.units.includes(u));
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 1; i < alive.length; i++) {
        const a = alive[i - 1];
        const b = alive[i];
        const overlap = a.r + b.r - (b.x - a.x);
        if (overlap <= 0) continue;
        if (a.side === b.side) {
          // The one behind gives way.
          if (a.side === 0) a.x -= overlap;
          else b.x += overlap;
        } else {
          const wa = this.effectiveWeight(a);
          const wb = this.effectiveWeight(b);
          const t = wb / (wa + wb);
          a.x -= overlap * t;
          b.x += overlap * (1 - t);
        }
      }
    }
  }

  /** Fire first-contact skills and clash events for the units at the front line. */
  private handleContact(g: Unit[], lane: number) {
    for (let i = 1; i < g.length; i++) {
      const a = g[i - 1];
      const b = g[i];
      if (a.side === b.side) continue;
      // a and b are front-liners facing each other.
      const newcomers = [a, b].filter((u) => !u.engaged);
      if (newcomers.length > 0) {
        a.engaged = true;
        b.engaged = true;
        const power = g.reduce((s, u) => s + u.weight, 0);
        this.events.push({ type: 'clash', lane, x: (a.x + b.x) / 2, power });
      }
      for (const u of [a, b]) {
        if (u.skillUsed) continue;
        const foe = u === a ? b : a;
        this.triggerSkill(u, foe, lane);
      }
    }
  }

  private triggerSkill(u: Unit, foe: Unit, lane: number) {
    const def = UNIT_DEFS[u.type];
    const dir = dirOf(u.side);
    const enemiesNear = (range: number) =>
      this.units.filter((e) => e.lane === lane && e.side !== u.side && Math.abs(e.x - u.x) <= range);
    switch (def.skill) {
      case 'headbutt': {
        u.skillUsed = true;
        for (const e of enemiesNear(180)) {
          e.kb += dir * 420;
          e.stunT = Math.max(e.stunT, 0.4);
        }
        this.events.push({ type: 'skill', skill: 'headbutt', side: u.side, lane, x: u.x + dir * u.r });
        break;
      }
      case 'kaboom': {
        u.skillUsed = true;
        for (const e of enemiesNear(170)) {
          e.kb += dir * 620;
          e.stunT = Math.max(e.stunT, 0.9);
        }
        this.events.push({ type: 'skill', skill: 'kaboom', side: u.side, lane, x: u.x });
        this.remove(u);
        break;
      }
      case 'stomp': {
        u.skillUsed = true;
        for (const e of enemiesNear(240)) e.stunT = Math.max(e.stunT, 1.4);
        this.events.push({ type: 'skill', skill: 'stomp', side: u.side, lane, x: u.x });
        break;
      }
      case 'dash': {
        u.skillUsed = true;
        // Teleport behind the enemy line it bumped into, if there is room.
        const foes = this.units.filter((e) => e.lane === lane && e.side !== u.side);
        let target = foe.x;
        for (const e of foes) {
          if (dir > 0 ? e.x >= foe.x : e.x <= foe.x) {
            target = dir > 0 ? Math.max(target, e.x + e.r) : Math.min(target, e.x - e.r);
          }
        }
        const landing = target + dir * (u.r + 4);
        const blocked = foes.some((e) => Math.abs(e.x - landing) < e.r + u.r);
        if (!blocked) {
          this.events.push({ type: 'skill', skill: 'dash', side: u.side, lane, x: u.x });
          u.x = landing;
          u.engaged = false;
        }
        break;
      }
      default:
        break;
    }
  }

  private updateSpitters(dt: number) {
    for (const u of this.units) {
      if (u.type !== 'llama' || u.stunT > 0) continue;
      u.spitCd -= dt;
      if (u.spitCd > 0) continue;
      const dir = dirOf(u.side);
      const target = this.units.find(
        (e) => e.lane === u.lane && e.side !== u.side && (e.x - u.x) * dir > 0 && Math.abs(e.x - u.x) < 340,
      );
      if (!target) continue;
      u.spitCd = 2.4;
      this.projectiles.push({ id: this.nextId++, side: u.side, lane: u.lane, x: u.x + dir * u.r, vx: dir * 520 });
      this.events.push({ type: 'skill', skill: 'spit', side: u.side, lane: u.lane, x: u.x });
    }
  }

  private updateProjectiles(dt: number) {
    for (const p of [...this.projectiles]) {
      p.x += p.vx * dt;
      const hit = this.units.find(
        (e) => e.lane === p.lane && e.side !== p.side && Math.abs(e.x - p.x) < e.r,
      );
      if (hit) {
        hit.dizzyT = 2.6;
        this.events.push({ type: 'spitHit', lane: p.lane, x: hit.x });
      }
      if (hit || p.x < FIELD_L - 100 || p.x > FIELD_R + 100) {
        this.projectiles.splice(this.projectiles.indexOf(p), 1);
      }
    }
  }

  private resolveEnds() {
    for (const u of [...this.units]) {
      const def = UNIT_DEFS[u.type];
      // Broke through the enemy gate.
      const scored = u.side === 0 ? u.x - u.r > FIELD_R : u.x + u.r < FIELD_L;
      if (scored) {
        this.remove(u);
        const scorer = this.players[u.side];
        const victim = this.players[u.side === 0 ? 1 : 0];
        scorer.combo = this.elapsed - scorer.lastScoreT <= COMBO_WINDOW ? scorer.combo + 1 : 1;
        scorer.lastScoreT = this.elapsed;
        scorer.breaks++;
        victim.hp = Math.max(0, victim.hp - def.damage);
        this.events.push({
          type: 'score',
          side: u.side,
          lane: u.lane,
          x: u.x,
          dmg: def.damage,
          combo: scorer.combo,
          unit: u.type,
        });
        if (victim.hp <= 0 || this.suddenDeath) {
          this.finish(u.side);
          return;
        }
        continue;
      }
      // Shoved back out of its own gate.
      const booted = u.side === 0 ? u.x < FIELD_L - 70 : u.x > FIELD_R + 70;
      if (booted && u.age > 0.6) {
        this.remove(u);
        this.events.push({ type: 'boot', side: u.side, lane: u.lane, x: u.x, unit: u.type });
      }
    }
  }

  private remove(u: Unit) {
    const i = this.units.indexOf(u);
    if (i >= 0) this.units.splice(i, 1);
  }

  private finish(winner: Side) {
    this.over = true;
    this.winner = winner;
    this.events.push({ type: 'over', winner });
  }
}
