import type { FloorPlan, Opening, Wall } from './schema';
import { Vec2, dist, projectOnSegment, sub, unit, dot } from './vec';

let counter = 0;
export const newId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const wallLength = (w: Wall) => dist(w.a, w.b);
export const snapValue = (v: number, step = 0.1) => Math.round(v / step) * step;

/** Encaixa o ponto em extremidades existentes (raio) ou na grade. */
export function snapPoint(plan: FloorPlan, p: Vec2, opts: { grid?: number; radius?: number } = {}): Vec2 {
  const { grid = 0.1, radius = 0.25 } = opts;
  let best: Vec2 | null = null, bd = radius;
  for (const w of plan.walls) for (const q of [w.a, w.b]) {
    const d = dist(q, p);
    if (d < bd) { bd = d; best = q; }
  }
  if (best) return [best[0], best[1]];
  return [+snapValue(p[0], grid).toFixed(6), +snapValue(p[1], grid).toFixed(6)];
}

export function nearestWall(plan: FloorPlan, p: Vec2, tol = 0.35): { wall: Wall; offset: number } | null {
  let best: { wall: Wall; offset: number } | null = null, bd = tol;
  for (const w of plan.walls) {
    const pr = projectOnSegment(w.a, w.b, p);
    if (pr.dist < bd) { bd = pr.dist; best = { wall: w, offset: pr.t }; }
  }
  return best;
}

export function makeOpening(wall: Wall, offset: number, type: Opening['type']): Opening {
  const width = type === 'door' ? 0.9 : 1.2;
  const L = wallLength(wall);
  const off = Math.min(Math.max(offset, width / 2 + 0.15), Math.max(width / 2 + 0.15, L - width / 2 - 0.15));
  return { id: newId('o'), wallId: wall.id, type, offset: +off.toFixed(3), width, height: type === 'door' ? 2.1 : 1.1, sill: type === 'door' ? 0 : 0.9 };
}

/** Cômodo retangular de paredes ligadas (4 paredes). */
export function rectangleWalls(x: number, y: number, w: number, d: number, thickness = 0.15, height = 2.8): Wall[] {
  const P: Vec2[] = [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
  return P.map((a, i) => ({ id: newId('w'), a: [a[0], a[1]], b: [P[(i + 1) % 4][0], P[(i + 1) % 4][1]], thickness, height }));
}

/** Posição (m) do ponto sobre a parede a partir de `a`. */
export const offsetAlong = (w: Wall, p: Vec2) => dot(sub(p, w.a), unit(sub(w.b, w.a)));
