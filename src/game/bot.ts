// A simple but scrappy computer opponent.

import { FIELD_L, FIELD_R, LANES, type Side, type Sim } from './sim';
import { UNIT_DEFS } from './units';

export type BotLevel = 'easy' | 'normal' | 'hard';

const THINK: Record<BotLevel, [number, number]> = {
  easy: [1.8, 3.2],
  normal: [1.0, 2.0],
  hard: [0.45, 1.0],
};

export class Bot {
  private wait = 1.5;
  constructor(
    private side: Side,
    private level: BotLevel = 'normal',
  ) {}

  reset() {
    this.wait = 1.5;
  }

  update(sim: Sim, dt: number) {
    this.wait -= dt;
    if (this.wait > 0 || sim.over) return;
    const [lo, hi] = THINK[this.level];
    this.wait = lo + Math.random() * (hi - lo);

    const me = sim.players[this.side];
    const affordable = me.hand
      .map((t, slot) => ({ t, slot }))
      .filter(({ t }) => UNIT_DEFS[t].cost <= me.energy);
    if (affordable.length === 0) return;
    // Save up a little on harder levels for heavy hitters.
    if (this.level !== 'easy' && me.energy < 4 && Math.random() < 0.4) return;

    const homeX = this.side === 0 ? FIELD_L : FIELD_R;
    // Score each lane: threat = enemy weight weighted by how close it is to my gate.
    const lanes = [...Array(LANES).keys()].map((lane) => {
      let threat = 0;
      let mine = 0;
      for (const u of sim.units) {
        if (u.lane !== lane) continue;
        const progress = 1 - Math.abs(u.x - homeX) / (FIELD_R - FIELD_L);
        if (u.side === this.side) mine += u.weight;
        else threat += u.weight * (0.5 + progress * 1.5);
      }
      return { lane, need: threat - mine, threat, mine };
    });
    lanes.sort((a, b) => b.need - a.need);

    let lane: number;
    const danger = lanes[0];
    if (danger.need > 0.5 && (this.level !== 'easy' || Math.random() < 0.6)) {
      lane = danger.lane;
    } else {
      // Attack an empty-ish lane.
      const open = lanes.filter((l) => l.threat === 0);
      lane = (open.length ? open : lanes)[Math.floor(Math.random() * (open.length || lanes.length))].lane;
    }

    // Pick a card: heavier when defending, spicy skills otherwise.
    const need = lanes.find((l) => l.lane === lane)!.need;
    affordable.sort((a, b) => {
      const da = UNIT_DEFS[a.t];
      const db = UNIT_DEFS[b.t];
      return need > 2 ? db.weight - da.weight : db.cost - da.cost + (Math.random() - 0.5) * 3;
    });
    sim.play(this.side, affordable[0].slot, lane);
  }
}
