// Draw Lucide icons onto a canvas (Lucide icons are 24x24 stroke paths).
import type { IconNode } from 'lucide';

const cache = new WeakMap<IconNode, Path2D>();

function toPath(node: IconNode): Path2D {
  let p = cache.get(node);
  if (p) return p;
  p = new Path2D();
  for (const [tag, a] of node) {
    const n = (k: string) => Number((a as Record<string, string | number>)[k] ?? 0);
    switch (tag) {
      case 'path':
        p.addPath(new Path2D(String(a.d)));
        break;
      case 'circle':
        p.moveTo(n('cx') + n('r'), n('cy'));
        p.arc(n('cx'), n('cy'), n('r'), 0, Math.PI * 2);
        break;
      case 'ellipse':
        p.moveTo(n('cx') + n('rx'), n('cy'));
        p.ellipse(n('cx'), n('cy'), n('rx'), n('ry'), 0, 0, Math.PI * 2);
        break;
      case 'rect': {
        const r = n('rx');
        p.roundRect(n('x'), n('y'), n('width'), n('height'), r);
        break;
      }
      case 'line':
        p.moveTo(n('x1'), n('y1'));
        p.lineTo(n('x2'), n('y2'));
        break;
      case 'polyline':
      case 'polygon': {
        const pts = String(a.points).trim().split(/[\s,]+/).map(Number);
        for (let i = 0; i < pts.length; i += 2) {
          if (i === 0) p.moveTo(pts[i], pts[i + 1]);
          else p.lineTo(pts[i], pts[i + 1]);
        }
        if (tag === 'polygon') p.closePath();
        break;
      }
    }
  }
  cache.set(node, p);
  return p;
}

export function drawIcon(
  ctx: CanvasRenderingContext2D,
  node: IconNode,
  x: number,
  y: number,
  size: number,
  color: string,
  opts: { fill?: string; width?: number; outline?: string } = {},
) {
  const path = toPath(node);
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (opts.fill) {
    ctx.fillStyle = opts.fill;
    ctx.fill(path);
  }
  if (opts.outline) {
    ctx.strokeStyle = opts.outline;
    ctx.lineWidth = (opts.width ?? 2) + 3;
    ctx.stroke(path);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = opts.width ?? 2;
  ctx.stroke(path);
  ctx.restore();
}
