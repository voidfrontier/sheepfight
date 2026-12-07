// Every sound in the game is synthesized on the fly with WebAudio:
// no audio files to download, license or host.

import type { UnitType } from '../game/units';

type Wave = OscillatorType;

class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  musicOn = localStorage.getItem('hh.music') !== 'off';
  sfxOn = localStorage.getItem('hh.sfx') !== 'off';

  // Music sequencer state
  private song: 'menu' | 'battle' | null = null;
  private tempo = 132;
  private transpose = 0;
  private step = 0;
  private nextNoteT = 0;
  private timer: number | null = null;
  private lastVoice = new Map<string, number>();

  /** Must be called from a user gesture (browsers block audio before one). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.8;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master.connect(comp).connect(this.ctx.destination);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.musicOn ? 0.32 : 0;
      this.musicBus.connect(this.master);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.sfxOn ? 0.9 : 0;
      this.sfxBus.connect(this.master);
      const len = this.ctx.sampleRate * 1.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMusic(on: boolean) {
    this.musicOn = on;
    localStorage.setItem('hh.music', on ? 'on' : 'off');
    if (this.ctx) this.musicBus.gain.setTargetAtTime(on ? 0.32 : 0, this.ctx.currentTime, 0.1);
  }
  setSfx(on: boolean) {
    this.sfxOn = on;
    localStorage.setItem('hh.sfx', on ? 'on' : 'off');
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.05);
  }

  // ---------- building blocks ----------
  private tone(opts: {
    type?: Wave;
    f0: number;
    f1?: number;
    dur: number;
    vol?: number;
    at?: number;
    attack?: number;
    bus?: 'sfx' | 'music';
    vibrato?: number;
    filter?: number;
  }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = (opts.at ?? ctx.currentTime) + 0.001;
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(opts.f0, t);
    if (opts.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.f1), t + opts.dur);
    const g = ctx.createGain();
    const vol = opts.vol ?? 0.3;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + (opts.attack ?? 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    let node: AudioNode = osc;
    if (opts.filter) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = opts.filter;
      node.connect(f);
      node = f;
    }
    if (opts.vibrato) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = opts.vibrato;
      lg.gain.value = opts.f0 * 0.06;
      lfo.connect(lg).connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + opts.dur + 0.05);
    }
    node.connect(g).connect(opts.bus === 'music' ? this.musicBus : this.sfxBus);
    osc.start(t);
    osc.stop(t + opts.dur + 0.05);
  }

  private noise(opts: { dur: number; vol?: number; freq?: number; freq1?: number; q?: number; type?: BiquadFilterType; at?: number; bus?: 'sfx' | 'music' }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = (opts.at ?? ctx.currentTime) + 0.001;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? 'bandpass';
    f.frequency.setValueAtTime(opts.freq ?? 1000, t);
    if (opts.freq1) f.frequency.exponentialRampToValueAtTime(opts.freq1, t + opts.dur);
    f.Q.value = opts.q ?? 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(opts.vol ?? 0.3, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    src.connect(f).connect(g).connect(opts.bus === 'music' ? this.musicBus : this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + opts.dur + 0.05);
  }

  /** A cartoon animal "voice": buzzy source through two formant filters with a pitch wobble. */
  private voice(f0: number, f1: number, dur: number, formants: [number, number], vol = 0.25, wobble = 7) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + 0.001;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.linearRampToValueAtTime(f1, t + dur);
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = wobble;
    lg.gain.value = f0 * 0.08;
    lfo.connect(lg).connect(osc.frequency);
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(vol, t + 0.03);
    out.gain.setValueAtTime(vol, t + dur * 0.7);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const fq of formants) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = fq;
      bp.Q.value = 6;
      osc.connect(bp).connect(out);
    }
    out.connect(this.sfxBus);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + dur + 0.05);
    lfo.stop(t + dur + 0.05);
  }

  // ---------- sound effects ----------
  /** Funny critter scream, throttled per animal so crowds don't turn to mush. */
  critter(type: UnitType, mood: 'spawn' | 'hurt' | 'win' = 'spawn') {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const key = type + mood;
    if ((this.lastVoice.get(key) ?? 0) > now - 0.12) return;
    this.lastVoice.set(key, now);
    const up = mood === 'hurt' ? 1.6 : mood === 'win' ? 1.25 : 1;
    const r = 0.9 + Math.random() * 0.2;
    switch (type) {
      case 'lamb':
        this.voice(330 * up * r, 300 * up * r, 0.45, [700, 1200], 0.28, 9);
        break;
      case 'goat':
        this.voice(260 * up * r, 240 * up * r, 0.5, [600, 1500], 0.28, 14);
        break;
      case 'cow':
        this.voice(110 * up * r, 85 * up * r, 0.8, [350, 800], 0.4, 4);
        break;
      case 'pig':
        this.voice(200 * up * r, 160 * up * r, 0.22, [500, 1100], 0.3, 25);
        this.noise({ dur: 0.15, freq: 600, q: 3, vol: 0.15 });
        break;
      case 'duck':
        this.voice(420 * up * r, 380 * up * r, 0.16, [900, 2200], 0.3, 30);
        break;
      case 'chick':
        this.tone({ type: 'triangle', f0: 1800 * up * r, f1: 2600 * up, dur: 0.09, vol: 0.12 });
        break;
      case 'llama':
        this.voice(240 * up * r, 330 * up * r, 0.4, [500, 900], 0.22, 5);
        break;
    }
  }

  spawn() {
    this.tone({ type: 'sine', f0: 300, f1: 900, dur: 0.12, vol: 0.2 });
  }
  clash(power: number) {
    const p = Math.min(1, power / 12);
    this.tone({ type: 'sine', f0: 220 - p * 120, f1: 60, dur: 0.25 + p * 0.2, vol: 0.4 + p * 0.3 });
    this.tone({ type: 'square', f0: 500 - p * 200, f1: 700, dur: 0.12, vol: 0.08, filter: 1500 }); // boing
    this.noise({ dur: 0.12, freq: 1800, q: 0.7, vol: 0.2 + p * 0.2 });
  }
  boing() {
    this.tone({ type: 'sine', f0: 180, f1: 620, dur: 0.3, vol: 0.3, vibrato: 18 });
  }
  bonk(combo: number) {
    this.tone({ type: 'square', f0: 900, f1: 120, dur: 0.18, vol: 0.18, filter: 2500 });
    this.noise({ dur: 0.35, freq: 400, q: 0.5, vol: 0.4 });
    // A rising "ding" that climbs with the combo.
    const base = 660 * Math.pow(1.122, Math.min(combo, 8));
    this.tone({ type: 'triangle', f0: base, dur: 0.35, vol: 0.2, at: (this.ctx?.currentTime ?? 0) + 0.08 });
    if (combo >= 2) this.tone({ type: 'triangle', f0: base * 1.5, dur: 0.4, vol: 0.18, at: (this.ctx?.currentTime ?? 0) + 0.16 });
  }
  boot() {
    this.tone({ type: 'sine', f0: 900, f1: 200, dur: 0.5, vol: 0.2, vibrato: 10 }); // slide whistle down
  }
  explosion() {
    this.noise({ dur: 0.9, freq: 900, freq1: 80, q: 0.6, type: 'lowpass', vol: 0.9 });
    this.tone({ type: 'sine', f0: 120, f1: 30, dur: 0.6, vol: 0.6 });
  }
  stomp() {
    this.tone({ type: 'sine', f0: 90, f1: 35, dur: 0.6, vol: 0.8 });
    this.noise({ dur: 0.4, freq: 250, q: 0.8, vol: 0.5, type: 'lowpass' });
  }
  headbutt() {
    this.tone({ type: 'square', f0: 140, f1: 60, dur: 0.15, vol: 0.25, filter: 900 });
    this.noise({ dur: 0.18, freq: 2500, q: 1, vol: 0.35 });
    this.tone({ type: 'sine', f0: 1200, f1: 1600, dur: 0.25, vol: 0.12, at: (this.ctx?.currentTime ?? 0) + 0.05, vibrato: 30 }); // tweety stars
  }
  spit() {
    this.noise({ dur: 0.18, freq: 3000, freq1: 900, q: 2, vol: 0.3 });
    this.tone({ type: 'sine', f0: 600, f1: 200, dur: 0.1, vol: 0.15 });
  }
  splat() {
    this.noise({ dur: 0.2, freq: 700, q: 1.5, vol: 0.3 });
  }
  puff() {
    this.noise({ dur: 0.5, freq: 400, freq1: 3000, q: 1.2, vol: 0.25 });
    this.tone({ type: 'sine', f0: 300, f1: 800, dur: 0.4, vol: 0.15 });
  }
  dash() {
    this.noise({ dur: 0.3, freq: 600, freq1: 5000, q: 3, vol: 0.3 });
    this.tone({ type: 'triangle', f0: 1400, f1: 2400, dur: 0.12, vol: 0.12 });
  }
  denied() {
    this.tone({ type: 'square', f0: 160, f1: 140, dur: 0.15, vol: 0.12, filter: 800 });
  }
  click() {
    this.tone({ type: 'triangle', f0: 800, f1: 1200, dur: 0.06, vol: 0.12 });
  }
  whistle() {
    const t = this.ctx?.currentTime ?? 0;
    this.tone({ type: 'sine', f0: 2200, dur: 0.18, vol: 0.2, vibrato: 40, at: t });
    this.tone({ type: 'sine', f0: 2200, dur: 0.4, vol: 0.2, vibrato: 40, at: t + 0.22 });
  }
  countdown(final: boolean) {
    this.tone({ type: 'square', f0: final ? 1046 : 523, dur: final ? 0.5 : 0.18, vol: 0.15, filter: 3000 });
  }
  cheer() {
    // Crowd-ish swell: a few detuned noisy bands.
    for (let i = 0; i < 3; i++) this.noise({ dur: 1.6, freq: 800 + i * 700, q: 2, vol: 0.12 });
  }
  fanfare(win: boolean) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = win ? [523, 659, 784, 1046, 784, 1046] : [392, 370, 349, 262];
    const lens = win ? [0.12, 0.12, 0.12, 0.3, 0.12, 0.6] : [0.3, 0.3, 0.3, 0.9];
    let at = t;
    notes.forEach((f, i) => {
      this.tone({ type: win ? 'square' : 'triangle', f0: f, f1: win ? undefined : f * 0.97, dur: lens[i], vol: 0.18, at, filter: 3000, vibrato: win ? 0 : 6 });
      at += lens[i];
    });
    if (win) this.cheer();
  }

  // ---------- music ----------
  playMusic(song: 'menu' | 'battle') {
    if (!this.ctx) return;
    if (this.song === song) return;
    this.song = song;
    this.tempo = song === 'menu' ? 112 : 138;
    this.transpose = 0;
    this.step = 0;
    this.nextNoteT = this.ctx.currentTime + 0.1;
    if (this.timer === null) this.timer = window.setInterval(() => this.schedule(), 50);
  }
  frenzyMusic() {
    this.tempo = 172;
    this.transpose = 2;
  }
  stopMusic() {
    this.song = null;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || !this.song) return;
    while (this.nextNoteT < ctx.currentTime + 0.15) {
      this.playStep(this.step, this.nextNoteT);
      this.nextNoteT += 60 / this.tempo / 2; // eighth notes
      this.step++;
    }
  }

  private playStep(step: number, at: number) {
    const semi = (n: number) => 261.63 * Math.pow(2, (n + this.transpose) / 12);
    const bar = Math.floor(step / 8) % 4;
    const pos = step % 8;
    const eighth = 60 / this.tempo / 2;
    // I - IV - V - I, oom-pah style.
    const roots = [0, 5, 7, 0];
    const chords = [
      [4, 7, 12],
      [9, 12, 17],
      [11, 14, 19],
      [4, 7, 12],
    ];
    if (this.song === 'battle') {
      if (pos % 2 === 0) {
        const bassNote = roots[bar] - 24 + (pos % 4 === 0 ? 0 : 7);
        this.tone({ type: 'triangle', f0: semi(bassNote), dur: eighth * 0.9, vol: 0.5, at, bus: 'music' });
        this.noise({ dur: 0.05, freq: 120, q: 1, vol: pos % 4 === 0 ? 0.35 : 0.1, type: 'lowpass', at, bus: 'music' });
      } else {
        for (const n of chords[bar]) this.tone({ type: 'square', f0: semi(n - 12), dur: eighth * 0.5, vol: 0.05, at, bus: 'music', filter: 1800 });
        this.noise({ dur: 0.04, freq: 8000, q: 1, vol: 0.08, type: 'highpass', at, bus: 'music' });
      }
      // Silly melody: scale runs + jumps, with a kazoo-ish timbre.
      const melody = [
        [12, null, 16, 19, 21, 19, 16, null],
        [17, null, 21, 24, 21, 17, 14, null],
        [19, 17, 14, 11, 14, 17, 19, 23],
        [24, null, 19, null, 16, 12, 12, null],
      ];
      const n = melody[bar][pos];
      if (n !== null) this.tone({ type: 'sawtooth', f0: semi(n), dur: eighth * 0.85, vol: 0.06, at, bus: 'music', filter: 2200, vibrato: 6 });
    } else {
      if (pos === 0 || pos === 4) this.tone({ type: 'triangle', f0: semi(roots[bar] - 24), dur: eighth * 1.8, vol: 0.45, at, bus: 'music' });
      if (pos === 2 || pos === 6) for (const n of chords[bar]) this.tone({ type: 'triangle', f0: semi(n - 12), dur: eighth * 0.6, vol: 0.06, at, bus: 'music' });
      const melody = [
        [7, null, 4, null, 7, 9, 7, null],
        [9, null, 5, null, 9, 12, 9, null],
        [11, 12, 14, null, 11, null, 7, null],
        [12, null, null, 7, 4, null, 0, null],
      ];
      const n = melody[bar][pos];
      if (n !== null) this.tone({ type: 'sine', f0: semi(n + 12), dur: eighth * 0.9, vol: 0.12, at, bus: 'music', vibrato: 5 });
    }
  }
}

export const audio = new AudioEngine();
