import './style.css';

document.documentElement.classList.add('js');
import { audio } from './audio/audio';
import { LANES, LANE_TOP, LANE_H, WORLD_W, type Side } from './game/sim';
import { Renderer, cardRect, HUD_H, type Ghost } from './render/renderer';
import { App } from './ui/app';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new Renderer(canvas);
const app = new App(renderer);

// ---------- audio unlock ----------
const unlock = () => {
  audio.unlock();
  if (app.inMenu) audio.playMusic('menu');
};
window.addEventListener('pointerdown', unlock, { once: true });
window.addEventListener('keydown', unlock, { once: true });

// ---------- resize ----------
const onResize = () => {
  renderer.resize();
  app.layoutChanged();
};
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 200));

// ---------- keyboard ----------
window.addEventListener('keydown', (e) => {
  const g = app.game;
  if (e.key === 'Escape' && app.dismiss) {
    e.preventDefault();
    app.dismiss();
    return;
  }
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
    app.togglePause();
    return;
  }
  if (app.inMenu || e.repeat) return;
  const local = g.labels.local;
  const solo: Side | null = local[0] && local[1] ? null : local[0] ? 0 : local[1] ? 1 : null;
  const p1: Side = solo ?? 0;
  const p2: Side = solo ?? 1;
  const k = e.key.toLowerCase();
  // In 1-player modes both key sets drive the single local player.
  if (k === 'w') g.moveLane(p1, -1);
  else if (k === 's') g.moveLane(p1, 1);
  else if (e.key === 'ArrowUp') g.moveLane(p2, -1);
  else if (e.key === 'ArrowDown') g.moveLane(p2, 1);
  else if ('1234'.includes(e.key)) g.playCard(p1, Number(e.key) - 1);
  else if ('7890'.includes(e.key)) g.playCard(p2, '7890'.indexOf(e.key));
  else return;
  e.preventDefault();
});

// ---------- touch / mouse ----------
// Cards can be dragged straight onto a lane, or tapped to send them down the
// currently selected lane. Tapping a lane on your half selects it.
interface Drag {
  side: Side;
  slot: number;
  moved: boolean;
  px: number;
  py: number;
  lane: number | null;
}
const drags = new Map<number, Drag>();
let hover: { side: Side; slot: number } | null = null;

function laneAt(y: number): number | null {
  if (y < LANE_TOP || y >= LANE_TOP + LANES * LANE_H) return null;
  return Math.floor((y - LANE_TOP) / LANE_H);
}

/** Which local side does a screen x belong to? */
function sideForX(x: number): Side | null {
  const local = app.game.labels.local;
  if (local[0] && local[1]) {
    const left = renderer.leftSide;
    return x < WORLD_W / 2 ? left : ((1 - left) as Side);
  }
  return local[0] ? 0 : local[1] ? 1 : null;
}

function cardAt(x: number, y: number): { side: Side; slot: number } | null {
  for (const side of [0, 1] as Side[]) {
    if (!app.game.labels.local[side]) continue;
    const onLeft = (side === 0) !== renderer.mirror;
    for (let slot = 0; slot < 4; slot++) {
      const r = cardRect(onLeft, slot);
      if (x >= r.x - 4 && x <= r.x + r.w + 4 && y >= r.y - 4 && y <= r.y + r.h + 4) return { side, slot };
    }
  }
  return null;
}

/** Rebuild the previews the renderer shows for dragged / hovered cards. */
function syncGhosts() {
  const g = app.game;
  const ghosts: Ghost[] = [];
  for (const d of drags.values()) {
    const type = g.view.players[d.side].hand[d.slot];
    if (!type) continue;
    ghosts.push(d.moved ? { side: d.side, type, lane: d.lane, px: d.px, py: d.py } : { side: d.side, type, lane: g.cursors[d.side] });
  }
  if (hover && !ghosts.some((x) => x.side === hover!.side)) {
    const type = g.view.players[hover.side].hand[hover.slot];
    if (type) ghosts.push({ side: hover.side, type, lane: g.cursors[hover.side] });
  }
  renderer.ghosts = app.inMenu || g.state === 'over' ? [] : ghosts;
}

canvas.addEventListener('pointerdown', (e) => {
  if (app.inMenu) return;
  const [x, y] = renderer.toWorld(e.clientX, e.clientY);
  if (y < HUD_H) return;
  const card = cardAt(x, y);
  if (card) {
    drags.set(e.pointerId, { ...card, moved: false, px: x, py: y, lane: null });
    canvas.setPointerCapture(e.pointerId);
    syncGhosts();
    return;
  }
  const lane = laneAt(y);
  const side = sideForX(x);
  if (lane !== null && side !== null) app.game.selectLane(side, lane);
});

canvas.addEventListener('pointermove', (e) => {
  const [x, y] = renderer.toWorld(e.clientX, e.clientY);
  const d = drags.get(e.pointerId);
  if (!d) {
    if (e.pointerType === 'mouse' && !app.inMenu) {
      hover = cardAt(x, y);
      canvas.style.cursor = hover ? 'grab' : laneAt(y) !== null ? 'pointer' : 'default';
      syncGhosts();
    }
    return;
  }
  d.px = x;
  d.py = y;
  const overCard = cardAt(x, y);
  if (!d.moved && overCard?.slot === d.slot && overCard.side === d.side) return;
  d.moved = true;
  d.lane = overCard ? null : laneAt(y);
  if (d.lane !== null) app.game.selectLane(d.side, d.lane);
  canvas.style.cursor = 'grabbing';
  syncGhosts();
});

const endDrag = (e: PointerEvent, cancel: boolean) => {
  const d = drags.get(e.pointerId);
  if (!d) return;
  drags.delete(e.pointerId);
  canvas.style.cursor = '';
  if (!cancel) {
    const [x, y] = renderer.toWorld(e.clientX, e.clientY);
    const over = cardAt(x, y);
    const lane = laneAt(y);
    if (!d.moved && over && over.side === d.side && over.slot === d.slot) app.game.playCard(d.side, d.slot);
    else if (d.moved && lane !== null && !over) app.game.playCard(d.side, d.slot, lane);
  }
  syncGhosts();
};
canvas.addEventListener('pointerup', (e) => endDrag(e, false));
canvas.addEventListener('pointercancel', (e) => endDrag(e, true));
canvas.addEventListener('pointerleave', () => {
  hover = null;
  syncGhosts();
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Pause automatically when the tab is hidden (local games only).
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !app.inMenu && app.game.state === 'play') app.showPause();
});

// ---------- main loop ----------
let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  app.game.update(dt);
  syncGhosts();
  app.game.draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handy for debugging in development builds only.
if (import.meta.env.DEV) (window as unknown as { __app: App }).__app = app;
