// Player nicknames: stored locally, cleaned up, with a fun random default.

export const NICK_MAX = 12;
export type NickSlot = 'p1' | 'p2';

const ADJ = {
  en: ['Fluffy', 'Turbo', 'Sneaky', 'Mighty', 'Wobbly', 'Bouncy', 'Grumpy', 'Sparkly', 'Chonky', 'Zippy', 'Noisy', 'Brave'],
  id: ['Kilat', 'Gembul', 'Lincah', 'Galak', 'Ceria', 'Jago', 'Bandel', 'Gesit', 'Imut', 'Sakti', 'Heboh', 'Nekat'],
};
const NOUN = {
  en: ['Lamb', 'Goat', 'Hog', 'Duck', 'Llama', 'Moo', 'Chick', 'Bonker', 'Herder', 'Shover'],
  id: ['Domba', 'Kambing', 'Bebek', 'Sapi', 'Ayam', 'Llama', 'Babi', 'Jagoan', 'Penggembala'],
};

export function randomNickname(rand: () => number = Math.random, lang: 'en' | 'id' = 'en'): string {
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  // Indonesian puts the adjective after the noun ("Sapi Kilat").
  for (let i = 0; i < 20; i++) {
    const name = lang === 'id' ? `${pick(NOUN.id)} ${pick(ADJ.id)}` : `${pick(ADJ.en)} ${pick(NOUN.en)}`;
    if (name.length <= NICK_MAX) return name;
  }
  return lang === 'id' ? 'Sapi Kilat' : 'Turbo Lamb';
}

/** Trim, drop control / markup characters, collapse spaces and cap the length. */
export function sanitizeNickname(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿]/g, '')
    .replace(/[<>"'`&\\{}[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NICK_MAX)
    .trim();
}

// A short, basic list (EN + ID). Matching ignores case, spacing and common
// look-alike digits, so it catches "B4ngs4t" and "f u c k" too.
const BAD = [
  'fuck', 'shit', 'bitch', 'cunt', 'asshole', 'dick', 'pussy', 'whore', 'slut', 'nigg', 'fag', 'rape', 'porn', 'nazi',
  'anjing', 'anjir', 'bangsat', 'kontol', 'memek', 'ngentot', 'entot', 'jancok', 'jancuk', 'goblok', 'tolol', 'bego',
  'peler', 'kampret', 'bajingan', 'keparat', 'pelacur', 'lonte', 'tai', 'tahi', 'pantek', 'puki',
];

function squash(s: string): string {
  const map: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', $: 's', '!': 'i' };
  return s
    .toLowerCase()
    .replace(/[01345 78@$!]/g, (c) => map[c] ?? c)
    .replace(/[^a-z]/g, '');
}

export function isRude(name: string): boolean {
  const flat = squash(name);
  // Short words only count as whole words, so "Tailwind" or "Begonia" stay fine.
  const words = name.toLowerCase().split(/[^a-z0-9@$!]+/).map(squash);
  return BAD.some((w) => (w.length <= 4 ? words.includes(w) || flat === w : flat.includes(w)));
}

export type NickCheck = { ok: true; name: string } | { ok: false; reason: 'empty' | 'rude' };

export function checkNickname(raw: unknown): NickCheck {
  const name = sanitizeNickname(raw);
  if (!name) return { ok: false, reason: 'empty' };
  if (isRude(name)) return { ok: false, reason: 'rude' };
  return { ok: true, name };
}

/** A name received from the other player: clean it, and fall back if it is empty or rude. */
export function safeRemoteNickname(raw: unknown, fallback: string): string {
  const c = checkNickname(raw);
  return c.ok ? c.name : fallback;
}

export function getNickname(slot: NickSlot, lang: 'en' | 'id' = 'en'): string {
  const key = `hh.nick.${slot}`;
  const stored = checkNickname(localStorage.getItem(key));
  if (stored.ok) return stored.name;
  const name = randomNickname(Math.random, lang);
  localStorage.setItem(key, name);
  return name;
}

export function setNickname(slot: NickSlot, raw: string): NickCheck {
  const c = checkNickname(raw);
  if (c.ok) localStorage.setItem(`hh.nick.${slot}`, c.name);
  return c;
}
