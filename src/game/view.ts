// What the renderer needs to draw a frame. Built from a local Sim, or
// rebuilt from network snapshots on an online guest.

import type { Side, Sim } from './sim';
import type { UnitType } from './units';

export interface UnitView {
  id: number;
  type: UnitType;
  side: Side;
  lane: number;
  x: number;
  r: number;
  stun: boolean;
  dizzy: boolean;
  puff: boolean;
  kb: number;
  vx: number;
  engaged: boolean;
}

export interface PlayerView {
  hp: number;
  energy: number;
  hand: UnitType[];
  next: UnitType;
  combo: number;
  sent: number;
  breaks: number;
}

export interface ViewState {
  units: UnitView[];
  projectiles: { id: number; side: Side; lane: number; x: number }[];
  players: [PlayerView, PlayerView];
  time: number;
  frenzy: boolean;
  suddenDeath: boolean;
  over: boolean;
  winner: Side | null;
}

export function viewOf(sim: Sim): ViewState {
  return {
    units: sim.units.map((u) => ({
      id: u.id,
      type: u.type,
      side: u.side,
      lane: u.lane,
      x: u.x,
      r: u.r,
      stun: u.stunT > 0,
      dizzy: u.dizzyT > 0,
      puff: u.puffT > 0,
      kb: u.kb,
      vx: u.vx,
      engaged: u.engaged,
    })),
    projectiles: sim.projectiles.map((p) => ({ id: p.id, side: p.side, lane: p.lane, x: p.x })),
    players: sim.players.map((p) => ({
      hp: p.hp,
      energy: p.energy,
      hand: [...p.hand],
      next: p.queue[0],
      combo: p.combo,
      sent: p.sent,
      breaks: p.breaks,
    })) as [PlayerView, PlayerView],
    time: sim.time,
    frenzy: sim.frenzy,
    suddenDeath: sim.suddenDeath,
    over: sim.over,
    winner: sim.winner,
  };
}

// ---- compact wire format ----
const TYPES: UnitType[] = ['chick', 'lamb', 'goat', 'pig', 'duck', 'llama', 'cow'];

export type WireUnit = [number, number, number, number, number, number, number, number, number];

export interface WireState {
  u: WireUnit[]; // id, typeIdx, side, lane, x, flags, kb, vx, r
  p: [number, number, number][]; // id, side*8+lane, x
  pl: [number, number, number[], number, number, number, number][]; // hp, energy*10, hand, next, combo, sent, breaks
  t: number;
  f: number; // flags: frenzy 1, sudden 2, over 4, winner1 8
}

export function encodeView(v: ViewState): WireState {
  return {
    u: v.units.map((u) => [
      u.id,
      TYPES.indexOf(u.type),
      u.side,
      u.lane,
      Math.round(u.x),
      (u.stun ? 1 : 0) | (u.dizzy ? 2 : 0) | (u.puff ? 4 : 0) | (u.engaged ? 8 : 0),
      Math.round(u.kb),
      Math.round(u.vx),
      u.r,
    ]),
    p: v.projectiles.map((p) => [p.id, p.side * 8 + p.lane, Math.round(p.x)]),
    pl: v.players.map((p) => [
      p.hp,
      Math.round(p.energy * 10),
      p.hand.map((h) => TYPES.indexOf(h)),
      TYPES.indexOf(p.next),
      p.combo,
      p.sent,
      p.breaks,
    ]),
    t: Math.round(v.time * 10) / 10,
    f: (v.frenzy ? 1 : 0) | (v.suddenDeath ? 2 : 0) | (v.over ? 4 : 0) | (v.winner === 1 ? 8 : 0),
  };
}

export function decodeView(w: WireState): ViewState {
  return {
    units: w.u.map(([id, ti, side, lane, x, fl, kb, vx, r]) => ({
      id,
      type: TYPES[ti],
      side: side as Side,
      lane,
      x,
      r,
      stun: !!(fl & 1),
      dizzy: !!(fl & 2),
      puff: !!(fl & 4),
      engaged: !!(fl & 8),
      kb,
      vx,
    })),
    projectiles: w.p.map(([id, sl, x]) => ({ id, side: (sl >> 3) as Side, lane: sl & 7, x })),
    players: w.pl.map(([hp, e, hand, next, combo, sent, breaks]) => ({
      hp,
      energy: e / 10,
      hand: hand.map((h) => TYPES[h]),
      next: TYPES[next],
      combo,
      sent,
      breaks,
    })) as [PlayerView, PlayerView],
    time: w.t,
    frenzy: !!(w.f & 1),
    suddenDeath: !!(w.f & 2),
    over: !!(w.f & 4),
    winner: w.f & 4 ? ((w.f & 8 ? 1 : 0) as Side) : null,
  };
}
