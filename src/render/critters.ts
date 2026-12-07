// Procedural cartoon critters. Each is drawn facing right, centred on its feet,
// at a nominal radius of 30; the caller scales and flips.

import type { UnitType } from '../game/units';

export const INK = '#2b2140';

export interface Pose {
  t: number; // seconds alive, drives idle wobble
  walk: number; // walk cycle phase (radians)
  moving: boolean;
  pushing: boolean;
  stunned: boolean;
  dizzy: boolean;
  puff: boolean;
  blink: boolean;
  hurt: boolean; // flying / knocked
  team: string;
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, stroke = true) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) ctx.stroke();
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string, rot = 0, stroke = true) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) ctx.stroke();
}

function legs(ctx: CanvasRenderingContext2D, xs: number[], top: number, len: number, p: Pose, color = INK, w = 5) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  xs.forEach((x, i) => {
    const swing = p.moving || p.pushing ? Math.sin(p.walk + (i % 2) * Math.PI) * (p.pushing ? 9 : 6) : 0;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x + swing - (p.pushing ? 4 : 0), top + len);
    ctx.stroke();
  });
  ctx.restore();
}

/** Big googly eye. Pupils jitter when stunned, spiral when dizzy. */
function eye(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, p: Pose, look = 1) {
  if (p.blink && !p.stunned && !p.hurt) {
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.quadraticCurveTo(x, y + r * 0.6, x + r, y);
    ctx.stroke();
    return;
  }
  circle(ctx, x, y, r, '#fff');
  if (p.stunned || p.hurt) {
    // X eyes
    ctx.save();
    ctx.lineWidth = 3;
    const k = r * 0.55;
    ctx.beginPath();
    ctx.moveTo(x - k, y - k);
    ctx.lineTo(x + k, y + k);
    ctx.moveTo(x + k, y - k);
    ctx.lineTo(x - k, y + k);
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (p.dizzy) {
    ctx.save();
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 5; a += 0.3) {
      const rr = (a / (Math.PI * 5)) * r * 0.8;
      const px = x + Math.cos(a + p.t * 8) * rr;
      const py = y + Math.sin(a + p.t * 8) * rr;
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }
  const jitter = p.pushing ? Math.sin(p.t * 40) * 0.8 : 0;
  circle(ctx, x + r * 0.35 * look + jitter, y + (p.pushing ? r * 0.15 : 0), r * 0.5, INK, false);
  circle(ctx, x + r * 0.45 * look, y - r * 0.2, r * 0.15, '#fff', false);
}

function cheek(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save();
  ctx.globalAlpha = 0.55;
  ellipse(ctx, x, y, r, r * 0.6, '#ff7aa8', 0, false);
  ctx.restore();
}

function mouth(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, p: Pose) {
  ctx.save();
  ctx.lineWidth = 3;
  if (p.pushing || p.hurt) {
    // Gritted / screaming open mouth
    ellipse(ctx, x, y + 2, w * 0.55, w * (p.hurt ? 0.7 : 0.35), '#7a1f3d');
  } else {
    ctx.beginPath();
    ctx.arc(x, y - w * 0.2, w * 0.5, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }
  ctx.restore();
}

/** A team-coloured bandana tied around the neck so you can always tell sides apart. */
function bandana(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, p: Pose, rot = 0.25) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = p.team;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -5, w, 10, 5);
  ctx.fill();
  ctx.stroke();
  // Knot tails flapping behind
  const flap = Math.sin(p.t * 14) * 4;
  ctx.beginPath();
  ctx.moveTo(-w / 2, 0);
  ctx.lineTo(-w / 2 - 14, -6 + flap);
  ctx.lineTo(-w / 2 - 10, 6 + flap);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawCritter(ctx: CanvasRenderingContext2D, type: UnitType, p: Pose) {
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  switch (type) {
    case 'lamb':
      return lamb(ctx, p);
    case 'chick':
      return chick(ctx, p);
    case 'goat':
      return goat(ctx, p);
    case 'pig':
      return pig(ctx, p);
    case 'duck':
      return duck(ctx, p);
    case 'llama':
      return llama(ctx, p);
    case 'cow':
      return cow(ctx, p);
  }
}

function lamb(ctx: CanvasRenderingContext2D, p: Pose) {
  legs(ctx, [-14, -5, 8, 16], -14, 14, p);
  const puffs: [number, number, number][] = [
    [-16, -30, 14],
    [-2, -38, 15],
    [12, -32, 13],
    [-10, -20, 13],
    [6, -20, 13],
    [-20, -18, 10],
  ];
  for (const [x, y, r] of puffs) circle(ctx, x, y, r, '#fff8ee');
  for (const [x, y, r] of puffs) circle(ctx, x, y, r - 3.5, '#fff8ee', false);
  // face
  ellipse(ctx, 24, -30, 12, 14, '#ffe0cc');
  circle(ctx, 18, -44, 7, '#fff8ee'); // tuft
  circle(ctx, 25, -46, 6, '#fff8ee');
  ellipse(ctx, 14, -30, 6, 3.5, '#ffb3c7', -0.6); // ear
  eye(ctx, 27, -34, 5, p);
  cheek(ctx, 31, -25, 4);
  mouth(ctx, 30, -20, 5, p);
  bandana(ctx, 12, -16, 18, p, 0.6);
}

function chick(ctx: CanvasRenderingContext2D, p: Pose) {
  legs(ctx, [-4, 6], -10, 10, p, '#ff9f1c', 3.5);
  circle(ctx, 0, -24, 17, '#ffd93b');
  // tuft
  ctx.beginPath();
  ctx.moveTo(-2, -40);
  ctx.quadraticCurveTo(-8, -52, 2, -50);
  ctx.quadraticCurveTo(4, -46, -2, -40);
  ctx.fillStyle = '#ffd93b';
  ctx.fill();
  ctx.stroke();
  // wing flapping
  ctx.save();
  ctx.translate(-6, -22);
  ctx.rotate(Math.sin(p.t * 25) * 0.5 - 0.2);
  ellipse(ctx, -6, 0, 8, 5, '#ffc300');
  ctx.restore();
  // beak
  ctx.beginPath();
  ctx.moveTo(14, -28);
  ctx.lineTo(25, p.hurt || p.pushing ? -28 : -25);
  ctx.lineTo(14, -21);
  ctx.closePath();
  ctx.fillStyle = '#ff9f1c';
  ctx.fill();
  ctx.stroke();
  eye(ctx, 7, -30, 5, p);
  cheek(ctx, 9, -19, 3);
  bandana(ctx, 0, -9, 14, p, 0.1);
}

function goat(ctx: CanvasRenderingContext2D, p: Pose) {
  legs(ctx, [-18, -8, 8, 18], -16, 16, p, '#5a3a20');
  ellipse(ctx, -2, -30, 26, 17, '#c9a27e');
  // tail
  ellipse(ctx, -27, -40, 4, 8, '#c9a27e', -0.6);
  // head
  ctx.save();
  ctx.translate(24, -42);
  ctx.rotate(p.pushing ? 0.35 : 0);
  ellipse(ctx, 0, 0, 13, 11, '#d8b590');
  // horns curl back
  ctx.save();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#7a5230';
  ctx.beginPath();
  ctx.arc(-6, -10, 9, Math.PI * 0.2, Math.PI * 1.4, true);
  ctx.stroke();
  ctx.restore();
  // goggles (rocket pilot)
  ctx.fillStyle = '#ff5d5d';
  ctx.fillRect(-12, -9, 24, 5);
  eye(ctx, 4, -3, 5.5, p);
  // beard
  ctx.beginPath();
  ctx.moveTo(6, 10);
  ctx.lineTo(10, 20);
  ctx.lineTo(13, 9);
  ctx.fillStyle = '#7a5230';
  ctx.fill();
  ctx.stroke();
  mouth(ctx, 9, 5, 5, p);
  ctx.restore();
  bandana(ctx, 14, -32, 16, p, 1.0);
  // Rocket flames when charging
  if (p.moving && !p.pushing) {
    const f = 8 + Math.sin(p.t * 50) * 4;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#ffb703';
    ctx.beginPath();
    ctx.moveTo(-28, -36);
    ctx.lineTo(-28 - f * 2, -30);
    ctx.lineTo(-28, -24);
    ctx.fill();
    ctx.fillStyle = '#fb5607';
    ctx.beginPath();
    ctx.moveTo(-28, -33);
    ctx.lineTo(-28 - f, -30);
    ctx.lineTo(-28, -27);
    ctx.fill();
    ctx.restore();
  }
}

function pig(ctx: CanvasRenderingContext2D, p: Pose) {
  legs(ctx, [-12, -4, 6, 14], -12, 12, p, '#c43c6a');
  circle(ctx, 0, -28, 22, '#ff9ec4');
  // curly tail
  ctx.save();
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let a = 0; a < Math.PI * 3; a += 0.3) {
    const r = 2 + a * 1.2;
    const x = -22 - Math.cos(a) * r * 0.6;
    const y = -32 + Math.sin(a) * r * 0.6;
    if (a === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
  // fuse + spark
  ctx.save();
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-4, -50);
  ctx.quadraticCurveTo(-10, -62, -2, -66);
  ctx.stroke();
  const s = 4 + Math.sin(p.t * 30) * 2;
  ctx.fillStyle = '#ffd60a';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const rr = i % 2 ? s : s * 2;
    ctx.lineTo(-2 + Math.cos(a) * rr, -66 + Math.sin(a) * rr);
  }
  ctx.fill();
  ctx.restore();
  // ears
  ctx.beginPath();
  ctx.moveTo(4, -46);
  ctx.lineTo(10, -58);
  ctx.lineTo(16, -44);
  ctx.fillStyle = '#ff9ec4';
  ctx.fill();
  ctx.stroke();
  // snout
  ellipse(ctx, 21, -26, 7, 9, '#ff7aa8');
  circle(ctx, 20, -29, 1.8, INK, false);
  circle(ctx, 20, -23, 1.8, INK, false);
  eye(ctx, 10, -36, 5, p);
  cheek(ctx, 8, -22, 4);
  mouth(ctx, 12, -14, 4, p);
  bandana(ctx, 0, -8, 20, p, 0);
}

function duck(ctx: CanvasRenderingContext2D, p: Pose) {
  legs(ctx, [-4, 6], -10, 10, p, '#ff9f1c', 4);
  ellipse(ctx, -2, -24, 20, 15, '#5fd3f3');
  // tail flick
  ctx.beginPath();
  ctx.moveTo(-20, -28);
  ctx.lineTo(-30, -36);
  ctx.lineTo(-18, -20);
  ctx.fillStyle = '#5fd3f3';
  ctx.fill();
  ctx.stroke();
  circle(ctx, 14, -40, 12, '#5fd3f3');
  // ninja mask band + flowing tails
  ctx.fillStyle = '#1f2a44';
  ctx.fillRect(2, -45, 24, 7);
  const flap = Math.sin(p.t * 18) * 5;
  ctx.beginPath();
  ctx.moveTo(3, -43);
  ctx.quadraticCurveTo(-12, -48 + flap, -22, -40 + flap);
  ctx.lineTo(-18, -36 + flap);
  ctx.quadraticCurveTo(-8, -40, 3, -39);
  ctx.fill();
  // beak
  ellipse(ctx, 28, -37, 8, 4, '#ff9f1c');
  eye(ctx, 18, -42, 4.5, p);
  bandana(ctx, 8, -28, 14, p, 0.9);
}

function llama(ctx: CanvasRenderingContext2D, p: Pose) {
  legs(ctx, [-16, -7, 7, 16], -18, 18, p, '#6d3fb3');
  ellipse(ctx, -2, -30, 24, 15, '#e9d5ff');
  // neck
  ctx.beginPath();
  ctx.roundRect(10, -66, 14, 40, 7);
  ctx.fillStyle = '#e9d5ff';
  ctx.fill();
  ctx.stroke();
  // head
  ellipse(ctx, 24, -68, 13, 9, '#e9d5ff');
  // ears
  ellipse(ctx, 14, -80, 3, 7, '#e9d5ff', -0.2);
  ellipse(ctx, 20, -81, 3, 7, '#e9d5ff', 0.2);
  // fabulous hair tuft
  circle(ctx, 13, -76, 5, '#ff70a6');
  circle(ctx, 19, -78, 5, '#ff70a6');
  // diva sunglasses
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.roundRect(19, -73, 15, 7, 3);
  ctx.fill();
  ctx.fillStyle = '#9b5de5';
  ctx.fillRect(21, -72, 4, 2);
  if (p.dizzy || p.stunned || p.hurt) eye(ctx, 26, -78, 4, p);
  // lips
  ellipse(ctx, 35, -63, 3.5, 2.5, '#ff4d8d');
  // saddle blanket
  ctx.fillStyle = p.team;
  ctx.beginPath();
  ctx.roundRect(-14, -44, 22, 12, 4);
  ctx.fill();
  ctx.stroke();
}

function cow(ctx: CanvasRenderingContext2D, p: Pose) {
  legs(ctx, [-24, -12, 10, 22], -18, 18, p, INK, 7);
  ellipse(ctx, -2, -40, 36, 26, '#ffffff');
  // spots
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(-2, -40, 34, 24, 0, 0, Math.PI * 2);
  ctx.clip();
  ellipse(ctx, -16, -50, 10, 8, INK, 0.4, false);
  ellipse(ctx, 6, -30, 8, 6, INK, -0.3, false);
  ellipse(ctx, -26, -28, 6, 5, INK, 0, false);
  ctx.restore();
  // sumo belt
  ctx.fillStyle = p.team;
  ctx.beginPath();
  ctx.roundRect(-36, -30, 70, 11, 4);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(-14, -21, 10, 14, 3);
  ctx.fill();
  ctx.stroke();
  // head
  ctx.save();
  ctx.translate(34, -50);
  ctx.rotate(p.pushing ? 0.25 : 0);
  // horns
  ellipse(ctx, -8, -18, 4, 7, '#fff1c1', -0.4);
  ellipse(ctx, 8, -18, 4, 7, '#fff1c1', 0.4);
  ellipse(ctx, 0, -2, 17, 16, '#ffffff');
  ellipse(ctx, 6, 8, 13, 9, '#ffb3c7');
  circle(ctx, 2, 7, 2, INK, false);
  circle(ctx, 10, 7, 2, INK, false);
  eye(ctx, 2, -8, 6, p);
  // sumo top-knot
  ellipse(ctx, -4, -17, 5, 4, INK, 0, false);
  ctx.restore();
}
