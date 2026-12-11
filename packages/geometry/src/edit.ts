import type { Floor, FloorPlan, Opening, Plan, Wall } from './schema';
import { emptyFloor } from './schema';
import { TOL, Vec2, add, dist, dot, mul, projectOnSegment, sub, unit } from './vec';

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

/* ---------- operações puras de edição (usadas pelo editor e testadas aqui) ---------- */

const NODE_TOL = TOL * 2;
const near = (a: Vec2, b: Vec2) => dist(a, b) <= NODE_TOL;

/** Mantém cada abertura inteira dentro da sua parede (afasta de extremidades). */
export function clampOpenings<T extends FloorPlan>(f: T): T {
  const byId = new Map(f.walls.map((w) => [w.id, w]));
  return {
    ...f,
    openings: f.openings.map((o) => {
      const w = byId.get(o.wallId);
      if (!w) return o;
      const lo = o.width / 2 + 0.15, hi = wallLength(w) - o.width / 2 - 0.15;
      if (hi < lo) return o;
      const off = Math.min(hi, Math.max(lo, o.offset));
      return off === o.offset ? o : { ...o, offset: +off.toFixed(3) };
    }),
  };
}

/** Move um nó (todas as extremidades coincidentes em `from`), mantendo as paredes ligadas. */
export function moveNode<T extends FloorPlan>(f: T, from: Vec2, to: Vec2): T {
  const mv = (p: Vec2): [number, number] => (near(p, from) ? [to[0], to[1]] : [p[0], p[1]]);
  return clampOpenings({ ...f, walls: f.walls.map((w) => ({ ...w, a: mv(w.a), b: mv(w.b) })) });
}

/** Translada uma parede; paredes ligadas nas extremidades acompanham (esticam). */
export function translateWall<T extends FloorPlan>(f: T, id: string, delta: Vec2): T {
  const w = f.walls.find((x) => x.id === id);
  if (!w) return f;
  const [wa, wb] = [w.a, w.b];
  const mv = (p: Vec2): [number, number] => {
    const q = near(p, wa) || near(p, wb) ? add(p, delta) : p;
    return [q[0], q[1]];
  };
  return clampOpenings({ ...f, walls: f.walls.map((x) => ({ ...x, a: mv(x.a), b: mv(x.b) })) });
}

/** Ajusta o comprimento movendo a extremidade `b` ao longo da direção da parede. */
export function setWallLength<T extends FloorPlan>(f: T, id: string, length: number): T {
  const w = f.walls.find((x) => x.id === id);
  if (!w || !(length >= 0.2)) return f;
  const d = unit(sub(w.b, w.a));
  const nb = add(w.a, mul(d, length));
  return moveNode(f, w.b, [+nb[0].toFixed(4), +nb[1].toFixed(4)]);
}

export const patchWall = <T extends FloorPlan>(f: T, id: string, patch: Partial<Pick<Wall, 'thickness' | 'height' | 'color'>>): T =>
  clampOpenings({ ...f, walls: f.walls.map((w) => (w.id === id ? { ...w, ...patch } : w)) });

export const patchOpening = <T extends FloorPlan>(f: T, id: string, patch: Partial<Omit<Opening, 'id' | 'wallId'>>): T =>
  clampOpenings({ ...f, openings: f.openings.map((o) => (o.id === id ? { ...o, ...patch } : o)) });

/** Novo pavimento acima do último (elevação = topo da parede mais alta + laje de 20 cm). */
export function addFloorAbove(plan: Plan): Plan {
  const top = plan.floors[plan.floors.length - 1];
  const h = Math.max(2.8, ...top.walls.map((w) => w.height));
  const n = plan.floors.length + 1;
  return { ...plan, floors: [...plan.floors, emptyFloor(newId('floor'), `Pavimento ${n}`, +(top.elevation + h + 0.2).toFixed(2))] };
}

/** Atualiza um pavimento por id. */
export const mapFloor = (plan: Plan, id: string, fn: (f: Floor) => Floor): Plan => ({ ...plan, floors: plan.floors.map((f) => (f.id === id ? fn(f) : f)) });
