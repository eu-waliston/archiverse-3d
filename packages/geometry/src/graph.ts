import type { Wall } from './schema';
import { TOL, Vec2, add, dist, mul, projectOnSegment, segmentIntersection, sub, unit } from './vec';

export interface Edge {
  id: string;
  n1: number;
  n2: number;
  thickness: number;
  height: number;
  /** Parede de origem e intervalo (em metros) que esta aresta cobre nela. */
  wallId: string;
  s0: number;
  s1: number;
}
export interface Graph {
  nodes: Vec2[];
  edges: Edge[];
}

/**
 * Planariza as paredes: divide cada parede nos cruzamentos e junções em T,
 * funde nós próximos (tolerância) e remove arestas duplicadas.
 */
export function planarize(walls: readonly Wall[], tol = TOL): Graph {
  const nodes: Vec2[] = [];
  const edges: Edge[] = [];
  const seen = new Map<string, number>();
  const nodeAt = (p: Vec2) => {
    for (let i = 0; i < nodes.length; i++) if (dist(nodes[i], p) <= tol) return i;
    nodes.push(p);
    return nodes.length - 1;
  };

  for (const w of walls) {
    const L = dist(w.a, w.b);
    if (L <= tol) continue;
    const d = unit(sub(w.b, w.a));
    const ts = [0, L];
    for (const o of walls) {
      if (o === w) continue;
      for (const p of [o.a, o.b]) {
        const pr = projectOnSegment(w.a, w.b, p);
        if (pr.dist <= tol && pr.t > tol && pr.t < L - tol) ts.push(pr.t);
      }
      const x = segmentIntersection(w.a, w.b, o.a, o.b);
      if (x) {
        const t = x.t * L;
        if (t > tol && t < L - tol) ts.push(t);
      }
    }
    ts.sort((p, q) => p - q);
    const u: number[] = [];
    for (const t of ts) if (!u.length || t - u[u.length - 1] > tol) u.push(t);
    const pt = (t: number): Vec2 => (t === 0 ? w.a : t === L ? w.b : add(w.a, mul(d, t)));

    for (let i = 0; i < u.length - 1; i++) {
      const n1 = nodeAt(pt(u[i]));
      const n2 = nodeAt(pt(u[i + 1]));
      if (n1 === n2) continue;
      const key = n1 < n2 ? `${n1}-${n2}` : `${n2}-${n1}`;
      const ex = seen.get(key);
      if (ex !== undefined) {
        edges[ex].thickness = Math.max(edges[ex].thickness, w.thickness);
        continue;
      }
      seen.set(key, edges.length);
      edges.push({ id: `${w.id}#${i}`, n1, n2, thickness: w.thickness, height: w.height, wallId: w.id, s0: u[i], s1: u[i + 1] });
    }
  }
  return { nodes, edges };
}
