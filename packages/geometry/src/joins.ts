import type { Graph } from './graph';
import { Vec2, add, lineIntersection, mul, perpL, signedArea, sub, unit, dist, dot } from './vec';

export interface Corner { left: Vec2; right: Vec2 }

const MITER_LIMIT = 3; // múltiplo da espessura; acima disso, a junção vira chanfro simples

/**
 * Para cada nó e cada aresta incidente, calcula os dois cantos da extremidade da parede
 * (esquerda/direita em relação à direção que sai do nó), com esquadria (miter) entre vizinhas.
 */
export function computeCorners(g: Graph): Map<string, Corner> {
  type Inc = { edge: number; d: Vec2; t: number; ang: number };
  const inc: Inc[][] = g.nodes.map(() => []);
  g.edges.forEach((e, i) => {
    const d = unit(sub(g.nodes[e.n2], g.nodes[e.n1]));
    inc[e.n1].push({ edge: i, d, t: e.thickness, ang: Math.atan2(d[1], d[0]) });
    inc[e.n2].push({ edge: i, d: mul(d, -1), t: e.thickness, ang: Math.atan2(-d[1], -d[0]) });
  });

  const out = new Map<string, Corner>();
  g.nodes.forEach((N, ni) => {
    const list = inc[ni].sort((a, b) => a.ang - b.ang);
    const n = list.length;
    const left = (e: Inc) => add(N, mul(perpL(e.d), e.t / 2));
    const right = (e: Inc) => sub(N, mul(perpL(e.d), e.t / 2));
    const res = list.map((e) => ({ e, left: left(e), right: right(e) }));
    if (n >= 2) {
      for (let i = 0; i < n; i++) {
        const e = list[i], f = list[(i + 1) % n];
        const x = lineIntersection(left(e), e.d, right(f), f.d);
        if (x && dist(x, N) <= MITER_LIMIT * Math.max(e.t, f.t)) {
          res[i].left = x;
          res[(i + 1) % n].right = x;
        }
      }
    }
    for (const r of res) out.set(`${ni}:${r.e.edge}`, { left: r.left, right: r.right });
  });
  return out;
}

/** Contorno (anti-horário) da parede de uma aresta, com cantos esquadrejados. */
export function edgeFootprint(g: Graph, corners: Map<string, Corner>, edgeIndex: number): Vec2[] {
  const e = g.edges[edgeIndex];
  const A = corners.get(`${e.n1}:${edgeIndex}`)!;
  const B = corners.get(`${e.n2}:${edgeIndex}`)!;
  const poly: Vec2[] = [A.left, B.right, B.left, A.right];
  return signedArea(poly) < 0 ? poly.reverse() : poly;
}

/** Recorta um polígono convexo/simples ao intervalo u∈[u0,u1] no referencial local da parede. */
export function clipPolygonU(poly: Vec2[], origin: Vec2, d: Vec2, u0: number, u1: number): Vec2[] {
  const n = perpL(d);
  let pts: Vec2[] = poly.map((p) => [dot(sub(p, origin), d), dot(sub(p, origin), n)] as Vec2);
  const clip = (inside: (p: Vec2) => boolean, at: (a: Vec2, b: Vec2) => Vec2) => {
    const res: Vec2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const ia = inside(a), ib = inside(b);
      if (ia) res.push(a);
      if (ia !== ib) res.push(at(a, b));
    }
    pts = res;
  };
  if (Number.isFinite(u0)) clip((p) => p[0] >= u0, (a, b) => [u0, a[1] + ((u0 - a[0]) / (b[0] - a[0])) * (b[1] - a[1])]);
  if (Number.isFinite(u1)) clip((p) => p[0] <= u1, (a, b) => [u1, a[1] + ((u1 - a[0]) / (b[0] - a[0])) * (b[1] - a[1])]);
  return pts.map((p) => add(add(origin, mul(d, p[0])), mul(n, p[1])));
}
