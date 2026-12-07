// Juice: particles, floating text, banners and screen shake.
// Positions are in *screen-world* space (already mirrored if needed).

export type ParticleKind = 'fluff' | 'dust' | 'star' | 'confetti' | 'feather' | 'spark' | 'splat' | 'ring' | 'smoke';

interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  rot: number;
  vr: number;
  color: string;
  gravity: number;
}

interface FloatText {
  text: string;
  x: number;
  y: number;
  life: number;
  max: number;
  color: string;
  size: number;
}

interface Banner {
  text: string;
  sub?: string;
  life: number;
  max: number;
  color: string;
  size: number;
}

export interface Flyer {
  // A critter launched into the air (booted or broke through the barn).
  type: string;
  team: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  scale: number;
  life: number;
  facing: number;
}

const CONFETTI = ['#ff006e', '#ffbe0b', '#3a86ff', '#8338ec', '#06d6a0', '#fb5607'];

export class Fx {
  particles: Particle[] = [];
  texts: FloatText[] = [];
  banners: Banner[] = [];
  flyers: Flyer[] = [];
  trauma = 0;
  flash = 0;
  flashColor = '#fff';
  shakeEnabled = localStorage.getItem('hh.shake') !== 'off';

  burst(kind: ParticleKind, x: number, y: number, n: number, opts: { speed?: number; color?: string; up?: number; size?: number; spread?: number } = {}) {
    const speed = opts.speed ?? 200;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      const max = kind === 'ring' ? 0.45 : kind === 'smoke' ? 1.1 : 0.6 + Math.random() * 0.7;
      this.particles.push({
        kind,
        x,
        y,
        vx: Math.cos(a) * s * (opts.spread ?? 1),
        vy: Math.sin(a) * s - (opts.up ?? 0),
        life: max,
        max,
        size: (opts.size ?? 8) * (0.6 + Math.random() * 0.8),
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 12,
        color: opts.color ?? (kind === 'confetti' ? CONFETTI[i % CONFETTI.length] : '#fff'),
        gravity: kind === 'fluff' || kind === 'feather' ? 120 : kind === 'smoke' || kind === 'ring' ? -20 : 600,
      });
    }
  }

  text(text: string, x: number, y: number, color = '#fff', size = 44) {
    this.texts.push({ text, x, y, life: 1.1, max: 1.1, color, size });
  }

  banner(text: string, color = '#ffbe0b', sub?: string, size = 110, dur = 1.6) {
    this.banners.push({ text, sub, life: dur, max: dur, color, size });
  }

  fly(f: Omit<Flyer, 'life'>) {
    this.flyers.push({ ...f, life: 2.5 });
  }

  shake(amount: number) {
    if (!this.shakeEnabled) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  flashScreen(amount: number, color = '#fff') {
    this.flash = Math.max(this.flash, amount);
    this.flashColor = color;
  }

  update(dt: number) {
    for (const p of this.particles) {
      p.life -= dt;
      p.vy += p.gravity * dt;
      const drag = p.kind === 'fluff' || p.kind === 'feather' || p.kind === 'confetti' ? 2.2 : 0.5;
      p.vx *= Math.exp(-drag * dt);
      if (p.kind !== 'ring') p.vy *= Math.exp(-drag * 0.5 * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this.particles.length > 900) this.particles.splice(0, this.particles.length - 900);
    for (const t of this.texts) {
      t.life -= dt;
      t.y -= 70 * dt;
    }
    this.texts = this.texts.filter((t) => t.life > 0);
    for (const b of this.banners) b.life -= dt;
    this.banners = this.banners.filter((b) => b.life > 0);
    for (const f of this.flyers) {
      f.life -= dt;
      f.vy += 1400 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.vr * dt;
    }
    this.flyers = this.flyers.filter((f) => f.life > 0 && f.y < 1300);
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    this.flash = Math.max(0, this.flash - dt * 3);
  }

  shakeOffset(time: number): [number, number, number] {
    const s = this.trauma * this.trauma;
    if (s <= 0) return [0, 0, 0];
    const n = (k: number) => Math.sin(time * 61 + k * 13.7) * Math.cos(time * 47 + k * 7.1);
    return [n(1) * 28 * s, n(2) * 28 * s, n(3) * 0.035 * s];
  }

  drawParticles(ctx: CanvasRenderingContext2D) {
    for (const p of this.particles) {
      const k = p.life / p.max;
      ctx.save();
      ctx.globalAlpha = Math.min(1, k * 2);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      switch (p.kind) {
        case 'fluff':
          ctx.fillStyle = p.color;
          ctx.strokeStyle = 'rgba(43,33,64,0.35)';
          ctx.lineWidth = 2;
          for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.arc(Math.cos(i * 2.1) * p.size * 0.5, Math.sin(i * 2.1) * p.size * 0.5, p.size * 0.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          break;
        case 'dust':
        case 'smoke':
          ctx.fillStyle = p.kind === 'dust' ? 'rgba(196,160,110,0.8)' : 'rgba(90,80,90,0.55)';
          ctx.beginPath();
          ctx.arc(0, 0, p.size * (1.6 - k), 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'star':
          ctx.fillStyle = p.color === '#fff' ? '#ffd60a' : p.color;
          ctx.strokeStyle = '#2b2140';
          ctx.lineWidth = 2;
          star(ctx, p.size);
          ctx.fill();
          ctx.stroke();
          break;
        case 'confetti':
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
          break;
        case 'feather':
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size, p.size * 0.35, 0, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'spark':
          ctx.strokeStyle = p.color === '#fff' ? '#ffd60a' : p.color;
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-p.size, 0);
          ctx.lineTo(p.size, 0);
          ctx.stroke();
          break;
        case 'splat':
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'ring':
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 8 * k;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * (1 - k) * 10 + 5, 0, Math.PI * 2);
          ctx.stroke();
          break;
      }
      ctx.restore();
    }
  }

  drawTexts(ctx: CanvasRenderingContext2D) {
    for (const t of this.texts) {
      const k = t.life / t.max;
      const pop = k > 0.85 ? 1 + (k - 0.85) * 4 : 1;
      ctx.save();
      ctx.globalAlpha = Math.min(1, k * 3);
      ctx.translate(t.x, t.y);
      ctx.scale(pop, pop);
      outlinedText(ctx, t.text, 0, 0, t.size, t.color);
      ctx.restore();
    }
  }

  drawBanners(ctx: CanvasRenderingContext2D, w: number, h: number) {
    this.banners.forEach((b, i) => {
      const age = b.max - b.life;
      const inT = Math.min(1, age / 0.25);
      const scale = easeOutBack(inT) * (b.life < 0.25 ? b.life / 0.25 : 1);
      ctx.save();
      ctx.translate(w / 2, h * 0.42 + i * 120);
      ctx.rotate(Math.sin(age * 6) * 0.03);
      ctx.scale(scale, scale);
      outlinedText(ctx, b.text, 0, 0, b.size, b.color);
      if (b.sub) outlinedText(ctx, b.sub, 0, b.size * 0.75, b.size * 0.36, '#fff');
      ctx.restore();
    });
  }
}

export function star(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
}

export function outlinedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string) {
  ctx.font = `${size}px "Lilita One", "Baloo 2", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(4, size * 0.16);
  ctx.strokeStyle = '#2b2140';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

export const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
