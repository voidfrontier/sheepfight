// Renders the Open Graph share image (1200x630) and the app icons with the
// game's own procedural art. Used only by scripts/og-image.mjs.
import '@fontsource/lilita-one/latin-400.css';
import { drawCritter, type Pose } from '../render/critters';
import { outlinedText, star } from '../render/fx';
import { TEAM } from '../render/renderer';
import type { UnitType } from '../game/units';

const params = new URLSearchParams(location.search);
const kind = params.get('kind') ?? 'og';
const size = Number(params.get('size') ?? 512);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

const pose = (team: string, extra: Partial<Pose> = {}): Pose => ({
  t: 1.3,
  walk: 1.2,
  moving: true,
  pushing: false,
  stunned: false,
  dizzy: false,
  puff: false,
  blink: false,
  hurt: false,
  team,
  ...extra,
});

function critter(type: UnitType, x: number, y: number, s: number, facing: 1 | -1, p: Pose, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = 'rgba(43,33,64,0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 34 * s, 9 * s, 0, 0, Math.PI * 2);
  if (rot === 0) ctx.fill();
  ctx.scale(facing * s, s);
  drawCritter(ctx, type, p);
  ctx.restore();
}

function starAt(x: number, y: number, r: number, rot = 0, color = '#ffd60a') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.strokeStyle = '#2b2140';
  ctx.lineWidth = 3;
  star(ctx, r);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawOg() {
  const W = 1200;
  const H = 630;
  canvas.width = W;
  canvas.height = H;
  // sky + sun rays
  const sky = ctx.createLinearGradient(0, 0, 0, 300);
  sky.addColorStop(0, '#6fcbff');
  sky.addColorStop(1, '#d4f1ff');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, 170);
  for (let i = 0; i < 16; i++) {
    ctx.rotate((Math.PI * 2) / 16);
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(900, -120);
    ctx.lineTo(900, 120);
    ctx.fill();
  }
  ctx.restore();
  // clouds
  ctx.fillStyle = '#fff';
  for (const [x, y, s] of [
    [120, 70, 1.1],
    [980, 55, 1.3],
    [760, 120, 0.7],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y + 10 * s, 26 * s, 0, Math.PI * 2);
    ctx.arc(x + 30 * s, y, 34 * s, 0, Math.PI * 2);
    ctx.arc(x + 64 * s, y + 10 * s, 24 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  // hills + grass
  ctx.fillStyle = '#9be37f';
  ctx.beginPath();
  ctx.moveTo(0, 330);
  for (let x = 0; x <= W; x += 30) ctx.lineTo(x, 300 - Math.sin(x / 140) * 22 - Math.sin(x / 47) * 6);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.fill();
  ctx.fillStyle = '#7bd36b';
  ctx.fillRect(0, 340, W, H - 340);
  ctx.fillStyle = 'rgba(214,176,120,0.45)';
  ctx.beginPath();
  ctx.roundRect(60, 500, W - 120, 70, 35);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 6;
  ctx.setLineDash([22, 18]);
  ctx.beginPath();
  ctx.moveTo(0, 430);
  ctx.lineTo(W, 430);
  ctx.stroke();
  ctx.setLineDash([]);
  // barns on both edges
  for (const [x, team] of [
    [0, TEAM[0]],
    [W - 70, TEAM[1]],
  ] as const) {
    ctx.fillStyle = '#d9534f';
    ctx.strokeStyle = '#2b2140';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(x - 10, 330, 80, 320, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = team;
    ctx.fillRect(x === 0 ? 56 : x - 6, 334, 12, 300);
  }

  // the brawl: blue pile vs pink pile
  const y = 560;
  const blue = TEAM[0];
  const pink = TEAM[1];
  critter('chick', 150, y, 1.3, 1, pose(blue));
  critter('chick', 205, y, 1.3, 1, pose(blue, { walk: 2.5 }));
  critter('lamb', 300, y, 1.75, 1, pose(blue, { pushing: true }));
  critter('cow', 465, y, 1.75, 1, pose(blue, { pushing: true }));
  critter('goat', 735, y, 1.8, -1, pose(pink, { pushing: true }));
  critter('pig', 880, y, 1.6, -1, pose(pink, { pushing: true }));
  critter('llama', 1030, y, 1.55, -1, pose(pink));
  // a booted duck flying off
  critter('duck', 1010, 360, 1.4, -1, pose(blue, { hurt: true }), -0.6);
  // impact burst between the piles
  ctx.save();
  ctx.translate(605, 470);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#2b2140';
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const r = i % 2 ? 34 : 70;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.8);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  outlinedText(ctx, 'BONK!', 605, 472, 40, '#ff006e');
  starAt(545, 395, 18, 0.3);
  starAt(675, 405, 14, -0.4);
  starAt(640, 365, 11, 0.8, '#fff');
  // fluff puffs
  ctx.fillStyle = '#fff8ee';
  ctx.strokeStyle = 'rgba(43,33,64,.35)';
  ctx.lineWidth = 2;
  for (const [fx, fy, r] of [
    [520, 430, 10],
    [700, 440, 8],
    [580, 405, 7],
    [660, 520, 9],
  ]) {
    ctx.beginPath();
    ctx.arc(fx, fy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // title
  ctx.save();
  ctx.translate(W / 2, 120);
  ctx.rotate(-0.03);
  outlinedText(ctx, 'HERD HAVOC', 0, 0, 132, '#ffbe0b');
  ctx.restore();
  ctx.save();
  ctx.translate(W / 2, 222);
  ctx.fillStyle = '#ff006e';
  ctx.strokeStyle = '#2b2140';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(-330, -32, 660, 64, 24);
  ctx.fill();
  ctx.stroke();
  outlinedText(ctx, 'Push. Bonk. Break the barn!', 0, 2, 40, '#fff');
  ctx.restore();
  // mode chips
  const chips = ['VS BOT', '2 PLAYERS', 'ONLINE'];
  let cx = W / 2 - 250;
  for (const c of chips) {
    ctx.fillStyle = '#fffaf0';
    ctx.strokeStyle = '#2b2140';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(cx - 75, 268, 150, 40, 14);
    ctx.fill();
    ctx.stroke();
    ctx.font = '24px "Lilita One"';
    ctx.fillStyle = '#2b2140';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(c, cx, 289);
    cx += 250;
  }
}

function drawIconImage(s: number) {
  canvas.width = s;
  canvas.height = s;
  ctx.scale(s / 512, s / 512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#9be37f');
  g.addColorStop(1, '#5fb653');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.arc(256, 230, 200, 0, Math.PI * 2);
  ctx.fill();
  critter('lamb', 236, 400, 4.8, 1, pose(TEAM[0], { moving: false, walk: 0 }));
  starAt(430, 92, 36, 0.3);
}

document.fonts.load('40px "Lilita One"').then(() => {
  if (kind === 'icon') drawIconImage(size);
  else drawOg();
  document.body.dataset.ready = '1';
});
