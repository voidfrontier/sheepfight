// Draws the whole battle: field, barns, critters, HUD, card panels and juice.

import { Clock, Flame, Heart, Zap, Skull, ChevronsRight, Pointer, Dumbbell } from 'lucide';
import {
  BASE_HP,
  FIELD_L,
  FIELD_R,
  HAND_SIZE,
  LANES,
  LANE_H,
  LANE_TOP,
  MAX_ENERGY,
  WORLD_H,
  WORLD_W,
  dirOf,
  laneY,
  type Side,
} from '../game/sim';
import { UNIT_DEFS, type UnitType } from '../game/units';
import type { UnitView, ViewState } from '../game/view';
import { t, unitText } from '../i18n';
import { INK, drawCritter } from './critters';
import { Fx, outlinedText, star } from './fx';
import { drawIcon } from './icons';

export const TEAM = ['#3a86ff', '#ff006e'] as const;
export const TEAM_DARK = ['#1d4fb8', '#a8004a'] as const;

// ---- layout (world units, 1600 x 900) ----
export const HUD_H = 140;
export const PANEL_W = 148;
export const CARD = { x: 8, y: 160, w: 132, h: 170, gap: 10 };
export const FEET = 38; // feet offset below lane centre

export interface Layout {
  mirror: boolean;
}

export function cardRect(screenLeft: boolean, slot: number) {
  const x = screenLeft ? CARD.x : WORLD_W - CARD.x - CARD.w;
  const y = CARD.y + slot * (CARD.h + CARD.gap);
  return { x, y, w: CARD.w, h: CARD.h };
}

interface Anim {
  walk: number;
  lastX: number;
  blinkT: number;
  squash: number;
  born: number;
  seen: number;
}

/** A card being hovered or dragged: previews where the critter will come out. */
export interface Ghost {
  side: Side;
  type: UnitType;
  lane: number | null; // lane it would be sent to
  px?: number; // pointer position (world coords) while dragging
  py?: number;
}

export interface Labels {
  names: [string, string];
  local: [boolean, boolean]; // which sides are controlled on this device
  keys: [string[] | null, string[] | null];
}

export class Renderer {
  ctx: CanvasRenderingContext2D;
  fx = new Fx();
  mirror = false;
  scale = 1;
  offX = 0;
  offY = 0;
  ghosts: Ghost[] = [];
  /** Sides that get the animated "drag a critter onto a lane" hint. */
  hints: Side[] = [];
  hintText = '';
  private dpr = 1;
  private bg: HTMLCanvasElement | null = null;
  private anims = new Map<number, Anim>();
  private time = 0;
  private barnHit: [number, number] = [0, 0];
  private cardPop: number[][] = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  private clouds = [...Array(6)].map((_, i) => ({ x: i * 300 + Math.random() * 200, y: 20 + Math.random() * 60, s: 0.6 + Math.random() * 0.6, v: 8 + Math.random() * 14 }));

  constructor(public canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.scale = Math.min(w / WORLD_W, h / WORLD_H);
    this.offX = (w - WORLD_W * this.scale) / 2;
    this.offY = (h - WORLD_H * this.scale) / 2;
  }

  /** Convert a client (CSS px) point to world coords. */
  toWorld(cx: number, cy: number): [number, number] {
    return [(cx - this.offX) / this.scale, (cy - this.offY) / this.scale];
  }

  sx(x: number) {
    return this.mirror ? WORLD_W - x : x;
  }
  /** Which side is drawn on the left of the screen. */
  get leftSide(): Side {
    return this.mirror ? 1 : 0;
  }

  hitBarn(side: Side) {
    this.barnHit[side] = 1;
  }
  popCard(side: Side, slot: number) {
    this.cardPop[side][slot] = 1;
  }
  /** Squash every critter near an impact point. */
  bump(lane: number, x: number, radius = 120) {
    this.bumpQueue.push({ lane, x, radius });
  }
  private bumpQueue: { lane: number; x: number; radius: number }[] = [];

  update(dt: number) {
    this.time += dt;
    this.fx.update(dt);
    for (let s = 0; s < 2; s++) {
      this.barnHit[s] = Math.max(0, this.barnHit[s] - dt * 2.5);
      for (let i = 0; i < HAND_SIZE; i++) this.cardPop[s][i] = Math.max(0, this.cardPop[s][i] - dt * 4);
    }
    for (const c of this.clouds) {
      c.x += c.v * dt;
      if (c.x > WORLD_W + 150) c.x = -150;
    }
  }

  draw(view: ViewState, labels: Labels, cursors: [number, number], dimmed = false) {
    const ctx = this.ctx;
    const [shx, shy, shr] = this.fx.shakeOffset(this.time);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#7bd36b';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, this.dpr * this.offX, this.dpr * this.offY);

    ctx.save();
    ctx.translate(WORLD_W / 2 + shx, WORLD_H / 2 + shy);
    ctx.rotate(shr);
    ctx.translate(-WORLD_W / 2, -WORLD_H / 2);

    ctx.drawImage(this.background(), 0, 0);
    this.drawClouds();
    this.drawCursors(cursors, labels);
    this.drawMouthGhosts();
    this.drawBarn(0, view.players[0].hp);
    this.drawBarn(1, view.players[1].hp);
    this.drawUnits(view);
    this.drawProjectiles(view);
    this.drawLanePower(view);
    this.fx.drawParticles(ctx);
    this.drawFlyers();
    this.fx.drawTexts(ctx);
    ctx.restore();

    this.drawHud(view, labels);
    this.drawPanels(view, labels, dimmed);
    this.drawPointerGhosts();
    if (!dimmed) this.drawHints(view, cursors);
    if (view.frenzy && !view.over) this.drawFrenzyEdge();
    this.fx.drawBanners(ctx, WORLD_W, WORLD_H);
    if (this.fx.flash > 0) {
      ctx.save();
      ctx.globalAlpha = this.fx.flash * 0.6;
      ctx.fillStyle = this.fx.flashColor;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
      ctx.restore();
    }
  }

  // ---------- background ----------
  private background(): HTMLCanvasElement {
    if (this.bg) return this.bg;
    const c = document.createElement('canvas');
    c.width = WORLD_W;
    c.height = WORLD_H;
    const g = c.getContext('2d')!;
    // sky
    const sky = g.createLinearGradient(0, 0, 0, HUD_H + 20);
    sky.addColorStop(0, '#8fd8ff');
    sky.addColorStop(1, '#d4f1ff');
    g.fillStyle = sky;
    g.fillRect(0, 0, WORLD_W, HUD_H + 20);
    // hills
    g.fillStyle = '#9be37f';
    g.beginPath();
    g.moveTo(0, HUD_H + 10);
    for (let x = 0; x <= WORLD_W; x += 40) g.lineTo(x, HUD_H - 10 - Math.sin(x / 170) * 18 - Math.sin(x / 63) * 6);
    g.lineTo(WORLD_W, HUD_H + 20);
    g.lineTo(0, HUD_H + 20);
    g.fill();
    // grass
    g.fillStyle = '#7bd36b';
    g.fillRect(0, HUD_H, WORLD_W, WORLD_H - HUD_H);
    // mowed stripes across lanes
    for (let i = 0; i < LANES; i++) {
      const y = LANE_TOP + i * LANE_H;
      g.fillStyle = i % 2 ? '#86dc74' : '#7ad06a';
      g.fillRect(FIELD_L - 100, y, FIELD_R - FIELD_L + 200, LANE_H);
      // dirt track
      g.fillStyle = 'rgba(214, 176, 120, 0.35)';
      g.beginPath();
      g.roundRect(FIELD_L, y + LANE_H / 2 + 8, FIELD_R - FIELD_L, 44, 22);
      g.fill();
    }
    // chalk separators
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 4;
    g.setLineDash([18, 16]);
    for (let i = 1; i < LANES; i++) {
      const y = LANE_TOP + i * LANE_H;
      g.beginPath();
      g.moveTo(FIELD_L, y);
      g.lineTo(FIELD_R, y);
      g.stroke();
    }
    g.setLineDash([]);
    // midline
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(WORLD_W / 2, LANE_TOP);
    g.lineTo(WORLD_W / 2, LANE_TOP + LANES * LANE_H);
    g.stroke();
    // grass tufts & flowers
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 160; i++) {
      const x = FIELD_L + rnd() * (FIELD_R - FIELD_L);
      const y = LANE_TOP + rnd() * LANES * LANE_H;
      if (rnd() < 0.8) {
        g.strokeStyle = '#5fb653';
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(x - 4, y);
        g.lineTo(x - 6, y - 8);
        g.moveTo(x, y);
        g.lineTo(x, y - 11);
        g.moveTo(x + 4, y);
        g.lineTo(x + 6, y - 8);
        g.stroke();
      } else {
        const col = ['#fff', '#ffd6e8', '#fff3a3'][Math.floor(rnd() * 3)];
        g.fillStyle = col;
        for (let k = 0; k < 5; k++) {
          g.beginPath();
          g.arc(x + Math.cos(k * 1.256) * 4, y + Math.sin(k * 1.256) * 4, 3.2, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = '#ffbe0b';
        g.beginPath();
        g.arc(x, y, 2.5, 0, Math.PI * 2);
        g.fill();
      }
    }
    this.bg = c;
    return c;
  }

  private drawClouds() {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const c of this.clouds) {
      const x = c.x;
      const y = c.y;
      const s = c.s;
      ctx.beginPath();
      ctx.arc(x, y + 10 * s, 22 * s, 0, Math.PI * 2);
      ctx.arc(x + 25 * s, y, 28 * s, 0, Math.PI * 2);
      ctx.arc(x + 55 * s, y + 10 * s, 20 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------- barns ----------
  private drawBarn(side: Side, hp: number) {
    const ctx = this.ctx;
    const onLeft = (side === 0) !== this.mirror;
    const hit = this.barnHit[side];
    const x0 = onLeft ? PANEL_W + 2 : FIELD_R;
    const w = FIELD_L - PANEL_W - 2;
    const top = HUD_H + 6;
    const bottom = LANE_TOP + LANES * LANE_H + 6;
    ctx.save();
    const wob = Math.sin(this.time * 60) * hit * 6;
    ctx.translate(wob, 0);
    // wall
    ctx.fillStyle = '#d9534f';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(x0, top, w, bottom - top, 10);
    ctx.fill();
    ctx.stroke();
    // planks
    ctx.strokeStyle = 'rgba(43,33,64,0.25)';
    ctx.lineWidth = 2;
    for (let px = x0 + 16; px < x0 + w; px += 16) {
      ctx.beginPath();
      ctx.moveTo(px, top + 4);
      ctx.lineTo(px, bottom - 4);
      ctx.stroke();
    }
    // team trim
    ctx.fillStyle = TEAM[side];
    ctx.fillRect(onLeft ? x0 + w - 12 : x0, top + 2, 12, bottom - top - 4);
    // gates per lane
    for (let i = 0; i < LANES; i++) {
      const y = laneY(i);
      const gx = onLeft ? x0 + w - 44 : x0 + 6;
      ctx.fillStyle = '#3b2430';
      ctx.beginPath();
      ctx.roundRect(gx, y - 40, 38, 90, [20, 20, 4, 4]);
      ctx.fill();
      ctx.strokeStyle = '#fff1c1';
      ctx.lineWidth = 4;
      ctx.stroke();
      // X brace
      ctx.strokeStyle = 'rgba(255,241,193,0.35)';
      ctx.beginPath();
      ctx.moveTo(gx + 4, y - 30);
      ctx.lineTo(gx + 34, y + 46);
      ctx.moveTo(gx + 34, y - 30);
      ctx.lineTo(gx + 4, y + 46);
      ctx.stroke();
    }
    // damage cracks
    const dmg = 1 - hp / BASE_HP;
    if (dmg > 0) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      const cracks = Math.floor(dmg * 10);
      for (let i = 0; i < cracks; i++) {
        const cy = top + 40 + ((i * 137) % (bottom - top - 80));
        const cx = x0 + 10 + ((i * 53) % (w - 20));
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + 8, cy + 12);
        ctx.lineTo(cx - 2, cy + 22);
        ctx.lineTo(cx + 6, cy + 34);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ---------- critters ----------
  private anim(u: UnitView): Anim {
    let a = this.anims.get(u.id);
    if (!a) {
      a = { walk: Math.random() * 6, lastX: u.x, blinkT: 1 + Math.random() * 3, squash: 0.6, born: this.time, seen: this.time };
      this.anims.set(u.id, a);
    }
    return a;
  }

  private drawUnits(view: ViewState) {
    const ctx = this.ctx;
    const dt = 1 / 60;
    for (const b of this.bumpQueue) {
      for (const u of view.units) if (u.lane === b.lane && Math.abs(u.x - b.x) < b.radius) this.anim(u).squash = 1;
    }
    this.bumpQueue = [];
    // Draw lane by lane, top to bottom, so lower lanes overlap upper ones.
    const sorted = [...view.units].sort((a, b) => a.lane - b.lane || a.x - b.x);
    for (const u of sorted) {
      const a = this.anim(u);
      a.seen = this.time;
      const moved = u.x - a.lastX;
      a.lastX = u.x;
      a.walk += Math.min(0.5, Math.abs(moved) * 0.12 + (u.engaged ? 0.35 : 0));
      a.squash = Math.max(0, a.squash - dt * 3);
      a.blinkT -= dt;
      if (a.blinkT < -0.12) a.blinkT = 1.5 + Math.random() * 3;
      const facing = dirOf(u.side) * (this.mirror ? -1 : 1);
      const scale = (u.r / UNIT_DEFS[u.type].radius) * (UNIT_DEFS[u.type].radius / 30) * (u.puff ? 1.45 : 1);
      const age = this.time - a.born;
      const spawnPop = age < 0.25 ? 0.4 + (age / 0.25) * 0.6 : 1;
      const hop = Math.abs(u.kb) > 60 ? Math.min(40, Math.abs(u.kb) * 0.06) : Math.abs(Math.sin(a.walk)) * (u.engaged ? 1 : 4);
      const sq = Math.sin(a.squash * Math.PI) * 0.25;
      const x = this.sx(u.x);
      const y = laneY(u.lane) + FEET;
      // shadow + team ring
      ctx.save();
      ctx.fillStyle = 'rgba(43,33,64,0.22)';
      ctx.beginPath();
      ctx.ellipse(x, y + 2, u.r * scale * 1.15, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = TEAM[u.side];
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.ellipse(x, y + 2, u.r * 1.05, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(x, y - hop);
      const lean = u.engaged ? 0.12 : 0;
      ctx.rotate(lean * facing + (Math.abs(u.kb) > 60 ? -Math.sign(u.kb) * 0.3 * (this.mirror ? -1 : 1) : 0));
      ctx.scale(facing * scale * spawnPop * (1 + sq), scale * spawnPop * (1 - sq));
      drawCritter(ctx, u.type, {
        t: this.time + u.id,
        walk: a.walk,
        moving: Math.abs(moved) > 0.3,
        pushing: u.engaged,
        stunned: u.stun,
        dizzy: u.dizzy,
        puff: u.puff,
        blink: a.blinkT < 0,
        hurt: Math.abs(u.kb) > 80,
        team: TEAM[u.side],
      });
      ctx.restore();

      // status bling
      const headY = y - hop - (u.type === 'llama' ? 95 : u.type === 'cow' ? 85 : 62) * scale;
      if (u.stun) {
        for (let i = 0; i < 3; i++) {
          const ang = this.time * 6 + (i * Math.PI * 2) / 3;
          ctx.save();
          ctx.translate(x + Math.cos(ang) * 22, headY + Math.sin(ang) * 6);
          ctx.fillStyle = '#ffd60a';
          ctx.strokeStyle = INK;
          ctx.lineWidth = 2;
          star(ctx, 8);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
      if (u.dizzy) {
        ctx.save();
        ctx.strokeStyle = '#7bd389';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, headY, 12 + Math.sin(this.time * 9) * 3, 0, Math.PI * 1.6);
        ctx.stroke();
        ctx.restore();
      }
      if (u.engaged && Math.sin(this.time * 8 + u.id) > 0.92) {
        // sweat drop
        this.fx.burst('splat', x - facing * 10, headY + 10, 1, { color: '#8fd8ff', speed: 80, size: 3, up: 120 });
      }
    }
    // forget anims for units that vanished
    for (const [id, a] of this.anims) if (this.time - a.seen > 1) this.anims.delete(id);
  }

  private drawProjectiles(view: ViewState) {
    const ctx = this.ctx;
    for (const p of view.projectiles) {
      const x = this.sx(p.x);
      const y = laneY(p.lane) - 10;
      ctx.save();
      ctx.fillStyle = '#9be37f';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      const d = dirOf(p.side) * (this.mirror ? -1 : 1);
      for (let i = 3; i > 0; i--) {
        ctx.globalAlpha = 0.25 * i;
        ctx.beginPath();
        ctx.arc(x - d * i * 10, y, 6 - i, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.ellipse(x, y, 11, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawFlyers() {
    const ctx = this.ctx;
    for (const f of this.fx.flyers) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      ctx.scale(f.facing * f.scale, f.scale);
      drawCritter(ctx, f.type as UnitType, {
        t: this.time,
        walk: this.time * 20,
        moving: true,
        pushing: false,
        stunned: false,
        dizzy: false,
        puff: false,
        blink: false,
        hurt: true,
        team: f.team,
      });
      ctx.restore();
    }
  }

  private gateX(side: Side, inset: number) {
    const onLeft = (side === 0) !== this.mirror;
    return onLeft ? FIELD_L + inset : FIELD_R - inset;
  }

  private drawCursors(cursors: [number, number], labels: Labels) {
    const ctx = this.ctx;
    for (const side of [0, 1] as Side[]) {
      if (!labels.local[side]) continue;
      const ghostLane = this.ghosts.find((g) => g.side === side && g.lane !== null)?.lane;
      const lane = ghostLane ?? cursors[side];
      const onLeft = (side === 0) !== this.mirror;
      const y = laneY(lane);
      const blink = 0.5 + 0.5 * Math.sin(this.time * 7);
      ctx.save();
      // lane glow on the player's half, fading towards the middle
      const gx0 = onLeft ? FIELD_L : FIELD_R;
      const gx1 = WORLD_W / 2;
      const grad = ctx.createLinearGradient(gx0, 0, gx1, 0);
      grad.addColorStop(0, TEAM[side]);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.28 + blink * 0.14;
      ctx.fillRect(Math.min(gx0, gx1), y - LANE_H / 2 + 4, Math.abs(gx1 - gx0), LANE_H - 8);
      // dashed outline
      ctx.globalAlpha = 0.55 + blink * 0.45;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 10]);
      ctx.lineDashOffset = -this.time * 40 * (onLeft ? 1 : -1);
      ctx.beginPath();
      ctx.roundRect(Math.min(gx0, gx1) + 2, y - LANE_H / 2 + 6, Math.abs(gx1 - gx0) - 4, LANE_H - 12, 18);
      ctx.stroke();
      ctx.setLineDash([]);
      // glowing ring at the gate mouth
      const mx = this.gateX(side, 0);
      ctx.globalAlpha = 0.35 + blink * 0.5;
      ctx.strokeStyle = TEAM[side];
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(mx, y + 6, 26 + blink * 6, 52 + blink * 6, 0, 0, Math.PI * 2);
      ctx.stroke();
      // three marching chevrons
      ctx.globalAlpha = 1;
      for (let i = 0; i < 3; i++) {
        const phase = (this.time * 1.6 + i / 3) % 1;
        const ax = this.gateX(side, 40 + phase * 150);
        ctx.save();
        ctx.globalAlpha = Math.sin(phase * Math.PI);
        ctx.translate(ax, y - 4);
        ctx.scale(onLeft ? 1 : -1, 1);
        drawIcon(ctx, ChevronsRight, 0, 0, 44, '#fff', { width: 3.5, outline: TEAM_DARK[side] });
        ctx.restore();
      }
      ctx.restore();
    }
  }

  /** Live push-power totals per lane, facing each other on the midline. */
  private drawLanePower(view: ViewState) {
    const ctx = this.ctx;
    const totals = [...Array(LANES)].map(() => [0, 0]);
    for (const u of view.units) totals[u.lane][u.side] += viewPower(u);
    const preview = [...Array(LANES)].map(() => [0, 0]);
    for (const g of this.ghosts) {
      if (g.lane === null) continue;
      const def = UNIT_DEFS[g.type];
      preview[g.lane][g.side] += def.weight * (def.skill === 'brood' ? 3 : 1);
    }
    const left = this.leftSide;
    const right = (1 - left) as Side;
    for (let lane = 0; lane < LANES; lane++) {
      const now = totals[lane];
      const add = preview[lane];
      if (now[0] + now[1] + add[0] + add[1] === 0) continue;
      const tot = [now[0] + add[0], now[1] + add[1]];
      const lead: Side | null = tot[0] === tot[1] ? null : tot[0] > tot[1] ? 0 : 1;
      const y = LANE_TOP + lane * LANE_H + 16;
      const cx = WORLD_W / 2;
      ctx.save();
      for (const side of [left, right]) {
        const onLeft = side === left;
        const text = add[side] > 0 ? `${fmtPower(now[side])}+${fmtPower(add[side])}` : fmtPower(now[side]);
        const leading = lead === side;
        const scale = leading ? 0.98 + Math.sin(this.time * 8) * 0.04 : 0.82;
        ctx.save();
        ctx.translate(cx + (onLeft ? -16 : 16), y);
        ctx.scale(scale, scale);
        ctx.font = '22px "Lilita One", sans-serif';
        const w = ctx.measureText(text).width + 40;
        const x0 = onLeft ? -w : 0;
        ctx.globalAlpha = tot[side] === 0 ? 0.55 : 1;
        ctx.fillStyle = add[side] > 0 ? '#06d6a0' : TEAM[side];
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(x0, -15, w, 30, 12);
        ctx.fill();
        ctx.stroke();
        drawIcon(ctx, Dumbbell, x0 + 16, 0, 18, '#fff', { width: 2.6 });
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x0 + 28, 1);
        ctx.restore();
      }
      // who is winning this lane: arrow in the push direction
      if (lead !== null) {
        const toRight = lead === left;
        ctx.save();
        ctx.translate(cx, y);
        ctx.scale(toRight ? 1 : -1, 1);
        drawIcon(ctx, ChevronsRight, 0, 0, 24, '#fff', { width: 3.5, outline: TEAM_DARK[lead] });
        ctx.restore();
      }
      ctx.restore();
    }
  }

  /** Translucent critter standing in the gate it would come out of. */
  private drawMouthGhosts() {
    const ctx = this.ctx;
    for (const g of this.ghosts) {
      if (g.lane === null) continue;
      const def = UNIT_DEFS[g.type];
      const facing = dirOf(g.side) * (this.mirror ? -1 : 1);
      const x = this.gateX(g.side, def.radius + 10);
      const y = laneY(g.lane) + FEET;
      const scale = def.radius / 30;
      ctx.save();
      ctx.globalAlpha = 0.5 + Math.sin(this.time * 8) * 0.15;
      ctx.translate(x, y - Math.abs(Math.sin(this.time * 7)) * 6);
      ctx.scale(facing * scale, scale);
      drawCritter(ctx, g.type, this.idlePose(g.side));
      ctx.restore();
    }
  }

  /** The card's critter following a dragging finger / mouse. */
  private drawPointerGhosts() {
    const ctx = this.ctx;
    for (const g of this.ghosts) {
      if (g.px === undefined || g.py === undefined) continue;
      const facing = dirOf(g.side) * (this.mirror ? -1 : 1);
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.translate(g.px, g.py + 30);
      ctx.rotate(Math.sin(this.time * 10) * 0.08);
      ctx.scale(facing * 1.1, 1.1);
      drawCritter(ctx, g.type, { ...this.idlePose(g.side), moving: true, walk: this.time * 14 });
      ctx.restore();
    }
  }

  private idlePose(side: Side) {
    return {
      t: this.time,
      walk: 0,
      moving: false,
      pushing: false,
      stunned: false,
      dizzy: false,
      puff: false,
      blink: false,
      hurt: false,
      team: TEAM[side],
    };
  }

  /** Animated pointer that drags from the first card to the active lane. */
  private drawHints(view: ViewState, cursors: [number, number]) {
    const ctx = this.ctx;
    for (const side of this.hints) {
      if (this.ghosts.some((g) => g.side === side)) continue;
      const onLeft = (side === 0) !== this.mirror;
      const p = view.players[side];
      const slot = Math.max(0, p.hand.findIndex((t) => p.energy >= UNIT_DEFS[t].cost));
      const c = cardRect(onLeft, slot);
      const fromX = c.x + c.w / 2;
      const fromY = c.y + c.h / 2;
      const toX = this.gateX(side, 150);
      const toY = laneY(cursors[side]);
      const k = (this.time % 2.2) / 2.2;
      const move = Math.min(1, Math.max(0, (k - 0.15) / 0.55));
      const e = move * move * (3 - 2 * move);
      const x = fromX + (toX - fromX) * e;
      const y = fromY + (toY - fromY) * e - Math.sin(e * Math.PI) * 60;
      const press = k < 0.15 || k > 0.75 ? 1 : 0;
      ctx.save();
      // dotted path
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 4;
      ctx.setLineDash([4, 12]);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fromX, fromY);
      ctx.quadraticCurveTo((fromX + toX) / 2, Math.min(fromY, toY) - 80, toX, toY);
      ctx.stroke();
      ctx.setLineDash([]);
      if (k > 0.15 && k < 0.8) {
        ctx.globalAlpha = 0.75;
        ctx.save();
        ctx.translate(x, y + 26);
        const f = dirOf(side) * (this.mirror ? -1 : 1);
        ctx.scale(f * 0.9, 0.9);
        drawCritter(ctx, p.hand[slot], { ...this.idlePose(side), moving: true, walk: this.time * 14 });
        ctx.restore();
        ctx.globalAlpha = 1;
      }
      drawIcon(ctx, Pointer, x + 18, y + 22, 54 - press * 6, INK, { fill: '#fff', width: 2.2 });
      // speech bubble
      const bx = onLeft ? FIELD_L + 260 : FIELD_R - 260;
      const by = toY - 92 < HUD_H + 30 ? toY + 92 : toY - 92;
      ctx.font = '26px "Lilita One", sans-serif';
      const w = ctx.measureText(this.hintText).width + 36;
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(bx - w / 2, by - 24, w, 48, 18);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.hintText, bx, by + 1);
      ctx.restore();
    }
  }

  private drawFrenzyEdge() {
    const ctx = this.ctx;
    const a = 0.25 + Math.sin(this.time * 10) * 0.12;
    const g = ctx.createRadialGradient(WORLD_W / 2, WORLD_H / 2, WORLD_H * 0.45, WORLD_W / 2, WORLD_H / 2, WORLD_W * 0.62);
    g.addColorStop(0, 'rgba(255,90,0,0)');
    g.addColorStop(1, `rgba(255,90,0,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  }

  // ---------- HUD ----------
  private drawHud(view: ViewState, labels: Labels) {
    const ctx = this.ctx;
    for (const side of [0, 1] as Side[]) {
      const p = view.players[side];
      const onLeft = (side === 0) !== this.mirror;
      const bx = onLeft ? 24 : WORLD_W - 24 - 560;
      // name tag
      ctx.save();
      ctx.fillStyle = TEAM[side];
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      const tagX = onLeft ? bx : bx + 560 - 120;
      ctx.roundRect(tagX, 16, 120, 44, 14);
      ctx.fill();
      ctx.stroke();
      // shrink long nicknames to fit the tag
      ctx.font = '30px "Lilita One", sans-serif';
      const nameW = ctx.measureText(labels.names[side]).width;
      outlinedText(ctx, labels.names[side], tagX + 60, 39, Math.max(14, Math.min(30, (30 * 104) / Math.max(1, nameW))), '#fff');
      // HP bar
      const hx = onLeft ? bx + 132 : bx;
      const hw = 428;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.roundRect(hx, 18, hw, 40, 20);
      ctx.fill();
      ctx.stroke();
      const k = Math.max(0, p.hp / BASE_HP);
      const fillW = (hw - 8) * k;
      ctx.fillStyle = k > 0.5 ? '#06d6a0' : k > 0.25 ? '#ffbe0b' : '#ef476f';
      ctx.beginPath();
      ctx.roundRect(onLeft ? hx + 4 : hx + hw - 4 - fillW, 22, Math.max(0, fillW), 32, 16);
      ctx.fill();
      const hix = onLeft ? hx + 26 : hx + hw - 26;
      drawIcon(ctx, Heart, hix, 38, 26, INK, { fill: '#ff4d6d', width: 2.5 });
      outlinedText(ctx, String(p.hp), onLeft ? hx + hw - 36 : hx + 36, 39, 28, '#fff');
      // energy pips
      const ey = 74;
      const ex = onLeft ? bx + 132 : bx;
      for (let i = 0; i < MAX_ENERGY; i++) {
        const fill = Math.max(0, Math.min(1, p.energy - i));
        const px = onLeft ? ex + i * 42 : ex + hw - 38 - i * 42;
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.beginPath();
        ctx.roundRect(px, ey, 38, 22, 8);
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.stroke();
        if (fill > 0) {
          ctx.fillStyle = fill >= 1 ? '#ffd60a' : 'rgba(255,214,10,0.55)';
          ctx.beginPath();
          ctx.roundRect(px + 3, ey + 3, 32 * fill, 16, 6);
          ctx.fill();
        }
      }
      const zx = onLeft ? bx + 104 : bx + 560 - 104;
      drawIcon(ctx, Zap, zx, ey + 11, 30, INK, { fill: '#ffd60a', width: 2.5 });
      outlinedText(ctx, String(Math.floor(p.energy)), onLeft ? zx - 34 : zx + 34, ey + 12, 28, '#ffd60a');
      ctx.restore();
      // combo badge
      if (p.combo >= 2) {
        outlinedText(ctx, `${t('combo')} x${p.combo}`, onLeft ? bx + 60 : bx + 500, 112, 26, '#ffbe0b');
      }
    }
    // timer
    ctx.save();
    const tx = WORLD_W / 2;
    ctx.fillStyle = view.frenzy ? '#ff5400' : '#fff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(tx - 92, 12, 184, 76, 24);
    ctx.fill();
    ctx.stroke();
    const secs = Math.ceil(view.time);
    const label = view.suddenDeath ? '!!' : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const pulse = view.frenzy && !view.over ? 1 + Math.max(0, Math.sin(this.time * 10)) * 0.08 : 1;
    ctx.translate(tx + 18, 51);
    ctx.scale(pulse, pulse);
    outlinedText(ctx, label, 0, 0, 50, view.frenzy ? '#fff' : '#ffbe0b');
    ctx.restore();
    drawIcon(ctx, view.suddenDeath ? Skull : view.frenzy ? Flame : Clock, tx - 58, 51, 32, INK, {
      fill: view.frenzy ? '#ffd60a' : '#fff',
      width: 2.5,
    });
  }

  // ---------- card panels ----------
  private drawPanels(view: ViewState, labels: Labels, dimmed: boolean) {
    const ctx = this.ctx;
    for (const side of [0, 1] as Side[]) {
      const onLeft = (side === 0) !== this.mirror;
      const p = view.players[side];
      const isLocal = labels.local[side];
      // panel backdrop
      ctx.save();
      ctx.fillStyle = side === 0 ? 'rgba(29,79,184,0.18)' : 'rgba(168,0,74,0.18)';
      ctx.fillRect(onLeft ? 0 : WORLD_W - PANEL_W, HUD_H, PANEL_W, WORLD_H - HUD_H);
      ctx.restore();
      for (let slot = 0; slot < HAND_SIZE; slot++) {
        const r = cardRect(onLeft, slot);
        const type = p.hand[slot];
        if (!type) continue;
        const def = UNIT_DEFS[type];
        const afford = p.energy >= def.cost;
        const pop = this.cardPop[side][slot];
        ctx.save();
        ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
        const s = 1 + Math.sin(pop * Math.PI) * 0.12;
        const wiggle = afford && isLocal ? Math.sin(this.time * 4 + slot) * 0.02 : 0;
        ctx.scale(s, s);
        ctx.rotate(wiggle);
        ctx.translate(-r.w / 2, -r.h / 2);
        // card body
        ctx.fillStyle = '#fffaf0';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(0, 0, r.w, r.h, 16);
        ctx.fill();
        ctx.stroke();
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(2, 2, r.w - 4, r.h - 4, 14);
        ctx.clip();
        ctx.fillStyle = def.color;
        ctx.globalAlpha = 0.35;
        ctx.fillRect(0, 0, r.w, r.h * 0.7);
        ctx.globalAlpha = 1;
        ctx.fillStyle = TEAM[side];
        ctx.fillRect(0, r.h - 34, r.w, 34);
        ctx.restore();
        // critter portrait
        ctx.save();
        ctx.translate(r.w / 2 + (type === 'llama' ? -6 : 0), r.h - 46);
        const ps = type === 'cow' ? 0.85 : type === 'chick' ? 1.3 : 1.05;
        ctx.scale((onLeft ? 1 : -1) * ps, ps);
        drawCritter(ctx, type, {
          t: this.time + slot,
          walk: this.time * 6,
          moving: false,
          pushing: false,
          stunned: false,
          dizzy: false,
          puff: false,
          blink: Math.sin(this.time * 1.3 + slot * 2) > 0.97,
          hurt: false,
          team: TEAM[side],
        });
        ctx.restore();
        // name
        ctx.font = '17px "Lilita One", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fff';
        ctx.fillText(unitText(type).name, r.w / 2, r.h - 17, r.w - 10);
        // unaffordable overlay: fills up as energy arrives (drawn under the badges so they stay readable)
        if (!afford || !isLocal || dimmed) {
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(0, 0, r.w, r.h, 16);
          ctx.clip();
          ctx.fillStyle = 'rgba(43,33,64,0.45)';
          const k = Math.min(1, p.energy / def.cost);
          ctx.fillRect(0, 0, r.w, r.h * (afford ? 1 : 1 - k));
          if (!isLocal) {
            ctx.fillStyle = 'rgba(43,33,64,0.2)';
            ctx.fillRect(0, 0, r.w, r.h);
          }
          ctx.restore();
        }
        // energy cost: yellow pill with a lightning bolt (same icon as the energy bar)
        statPill(ctx, 4, 4, Zap, String(def.cost), '#ffd60a', INK);
        // push power: purple pill with a dumbbell
        const power = def.skill === 'brood' ? `${def.weight}x3` : String(def.weight);
        statPill(ctx, r.w - 4, 4, Dumbbell, power, '#8338ec', '#fff', true);
        // key hint
        const keys = labels.keys[side];
        if (keys) {
          ctx.fillStyle = 'rgba(43,33,64,0.8)';
          ctx.beginPath();
          ctx.roundRect(r.w - 30, r.h - 60, 24, 22, 6);
          ctx.fill();
          ctx.font = '15px "Lilita One", sans-serif';
          ctx.fillStyle = '#fff';
          ctx.textAlign = 'center';
          ctx.fillText(keys[slot], r.w - 18, r.h - 48);
        }
        ctx.restore();
      }
    }
  }
}

/** Small rounded badge with a Lucide icon and a number, used on cards. */
function statPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  node: Parameters<typeof drawIcon>[1],
  text: string,
  bg: string,
  fg: string,
  alignRight = false,
) {
  ctx.save();
  ctx.font = '22px "Lilita One", sans-serif';
  const tw = ctx.measureText(text).width;
  const w = 30 + tw + 8;
  const left = alignRight ? x - w : x;
  ctx.fillStyle = bg;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(left, y, w, 32, 12);
  ctx.fill();
  ctx.stroke();
  drawIcon(ctx, node, left + 16, y + 16, 20, fg, { width: 2.6, fill: bg === '#ffd60a' ? '#fff3a3' : undefined });
  ctx.fillStyle = fg;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, left + 29, y + 17);
  ctx.restore();
}

/** Push power a critter adds to its lane right now (mirrors Sim.effectiveWeight). */
export function viewPower(u: UnitView): number {
  let w = UNIT_DEFS[u.type].weight;
  if (u.puff) w += 3;
  if (u.dizzy) w *= 0.5;
  if (u.stun) w *= 0.5;
  return w;
}

const fmtPower = (n: number) => (Math.round(n * 2) / 2).toString();
