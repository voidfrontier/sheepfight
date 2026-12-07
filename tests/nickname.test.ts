import { describe, expect, it } from 'vitest';
import { NICK_MAX, checkNickname, isRude, randomNickname, safeRemoteNickname, sanitizeNickname } from '../src/nickname';

describe('nickname', () => {
  it('cleans text and caps the length', () => {
    expect(sanitizeNickname('  <b>Hi</b>   there\u0000 ')).toBe('bHi/b there');
    expect(sanitizeNickname('A'.repeat(40))).toHaveLength(NICK_MAX);
    expect(sanitizeNickname('Sapi  Kilat')).toBe('Sapi Kilat');
  });

  it('blocks basic rude words, including look-alikes', () => {
    expect(isRude('B4ngs4t')).toBe(true);
    expect(isRude('f u c k')).toBe(true);
    expect(isRude('Kontol99')).toBe(true);
    expect(isRude('tai')).toBe(true);
    expect(checkNickname('anjing').ok).toBe(false);
  });

  it('allows normal names', () => {
    for (const n of ['Budi', 'Tailwind', 'Begonia', 'Babi Bom', 'Gilang', 'Turbo Lamb', 'Sapi Kilat']) {
      expect(isRude(n), n).toBe(false);
    }
  });

  it('rejects empty names', () => {
    expect(checkNickname('   ')).toEqual({ ok: false, reason: 'empty' });
  });

  it('makes fitting random names in both languages', () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 50; i++) {
      for (const lang of ['en', 'id'] as const) {
        const n = randomNickname(rand, lang);
        expect(n.length).toBeLessThanOrEqual(NICK_MAX);
        expect(checkNickname(n).ok).toBe(true);
      }
    }
  });

  it('falls back for bad remote names', () => {
    expect(safeRemoteNickname('<x>', 'RIVAL')).toBe('x');
    expect(safeRemoteNickname('bangsat', 'RIVAL')).toBe('RIVAL');
    expect(safeRemoteNickname(42, 'RIVAL')).toBe('42');
  });
});
