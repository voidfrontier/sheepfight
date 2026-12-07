import { describe, expect, it } from 'vitest';
import { BASE_HP, Sim } from '../src/game/sim';
import { UNIT_DEFS } from '../src/game/units';

function run(sim: Sim, seconds: number, dt = 1 / 60) {
  for (let t = 0; t < seconds && !sim.over; t += dt) sim.step(dt);
}

function forceHand(sim: Sim, side: 0 | 1, type: keyof typeof UNIT_DEFS) {
  sim.players[side].hand[0] = type;
  sim.players[side].energy = 10;
}

describe('Sim', () => {
  it('cycles the hand and spends energy', () => {
    const sim = new Sim(1);
    forceHand(sim, 0, 'goat');
    const before = sim.players[0].energy;
    expect(sim.play(0, 0, 2)).toBe(true);
    expect(sim.players[0].energy).toBe(before - UNIT_DEFS.goat.cost);
    expect(sim.players[0].queue.at(-1)).toBe('goat');
    expect(sim.units).toHaveLength(1);
  });

  it('refuses a card the player cannot afford', () => {
    const sim = new Sim(1);
    sim.players[0].hand[0] = 'cow';
    sim.players[0].energy = 1;
    expect(sim.play(0, 0, 0)).toBe(false);
    expect(sim.takeEvents().some((e) => e.type === 'denied')).toBe(true);
  });

  it('an unopposed unit breaks through and damages the barn', () => {
    const sim = new Sim(2);
    forceHand(sim, 0, 'goat');
    sim.play(0, 0, 1);
    run(sim, 15);
    expect(sim.players[1].hp).toBe(BASE_HP - UNIT_DEFS.goat.damage);
    expect(sim.units).toHaveLength(0);
  });

  it('the heavier side wins a push', () => {
    const sim = new Sim(3);
    forceHand(sim, 0, 'cow');
    forceHand(sim, 1, 'lamb');
    sim.play(0, 0, 0);
    sim.play(1, 0, 0);
    run(sim, 8);
    const cow = sim.units.find((u) => u.type === 'cow')!;
    const x0 = cow.x;
    run(sim, 2);
    // Locked in a push, the cow still moves forward.
    expect(cow.x).toBeGreaterThan(x0);
    run(sim, 30);
    expect(sim.players[0].hp).toBe(BASE_HP);
    expect(sim.players[1].hp).toBeLessThan(BASE_HP);
  });

  it('chick brood spawns three chicks', () => {
    const sim = new Sim(4);
    forceHand(sim, 1, 'chick');
    sim.play(1, 0, 3);
    run(sim, 0.6);
    expect(sim.units.filter((u) => u.type === 'chick')).toHaveLength(3);
  });

  it('kaboom pig explodes on contact and knocks enemies back', () => {
    const sim = new Sim(5);
    forceHand(sim, 0, 'pig');
    forceHand(sim, 1, 'goat');
    sim.play(0, 0, 2);
    sim.play(1, 0, 2);
    let exploded = false;
    for (let i = 0; i < 600 && !exploded; i++) {
      sim.step(1 / 60);
      exploded = sim.takeEvents().some((e) => e.type === 'skill' && e.skill === 'kaboom');
    }
    expect(exploded).toBe(true);
    expect(sim.units.some((u) => u.type === 'pig')).toBe(false);
    const goat = sim.units.find((u) => u.type === 'goat')!;
    expect(goat.kb).toBeGreaterThan(0);
  });

  it('ends the match when the clock runs out with different HP', () => {
    const sim = new Sim(6);
    sim.players[1].hp = 5;
    sim.time = 0.05;
    run(sim, 0.2);
    expect(sim.over).toBe(true);
    expect(sim.winner).toBe(0);
  });

  it('goes to sudden death on a tie', () => {
    const sim = new Sim(7);
    sim.time = 0.05;
    run(sim, 0.2);
    expect(sim.over).toBe(false);
    expect(sim.suddenDeath).toBe(true);
    forceHand(sim, 1, 'duck');
    sim.play(1, 0, 4);
    run(sim, 20);
    expect(sim.winner).toBe(1);
  });
});
