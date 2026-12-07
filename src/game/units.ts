// Unit roster. Every character here is an original design for Herd Havoc.

export type UnitType = 'chick' | 'lamb' | 'goat' | 'pig' | 'duck' | 'llama' | 'cow';

export type SkillId = 'brood' | 'puff' | 'headbutt' | 'kaboom' | 'dash' | 'spit' | 'stomp';

export interface UnitDef {
  type: UnitType;
  cost: number;
  weight: number;
  speed: number; // px per second when walking freely
  radius: number;
  damage: number; // barn damage when it breaks through
  skill: SkillId;
  color: string; // main body colour (used by UI cards too)
  accent: string;
}

export const UNIT_DEFS: Record<UnitType, UnitDef> = {
  chick: { type: 'chick', cost: 2, weight: 1, speed: 125, radius: 20, damage: 1, skill: 'brood', color: '#ffd93b', accent: '#ff9f1c' },
  lamb: { type: 'lamb', cost: 2, weight: 2, speed: 85, radius: 30, damage: 2, skill: 'puff', color: '#fff8ee', accent: '#ffb3c7' },
  goat: { type: 'goat', cost: 3, weight: 3, speed: 105, radius: 32, damage: 3, skill: 'headbutt', color: '#c9a27e', accent: '#7a5230' },
  pig: { type: 'pig', cost: 3, weight: 1, speed: 100, radius: 29, damage: 2, skill: 'kaboom', color: '#ff9ec4', accent: '#e0527f' },
  duck: { type: 'duck', cost: 3, weight: 1, speed: 145, radius: 25, damage: 3, skill: 'dash', color: '#5fd3f3', accent: '#1f2a44' },
  llama: { type: 'llama', cost: 4, weight: 2, speed: 72, radius: 31, damage: 2, skill: 'spit', color: '#e9d5ff', accent: '#9b5de5' },
  cow: { type: 'cow', cost: 6, weight: 6, speed: 52, radius: 42, damage: 5, skill: 'stomp', color: '#ffffff', accent: '#2b2b2b' },
};

export const UNIT_TYPES: UnitType[] = ['chick', 'lamb', 'goat', 'pig', 'duck', 'llama', 'cow'];
