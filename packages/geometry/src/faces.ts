import type { Graph } from './graph';
import { TOL, signedArea } from './vec';

export interface HalfEdge {
  edge: number;
  from: number;
  to: number;
}

/** Índices das arestas que não são "pendentes" (removendo iterativamente nós de grau 1). */
export function activeEdges(g: Graph): Set<number> {
  const alive = new Set(g.edges.map((_, i) => i));
  const deg = g.nodes.map(() => 0);
  for (const e of g.edges) { deg[e.n1]++; deg[e.n2]++; }
  let changed = true;
  while (changed) {
    changed = false;
    for (const i of [...alive]) {
      const e = g.edges[i];
      if (deg[e.n1] === 1 || deg[e.n2] === 1) {
        alive.delete(i);
        deg[e.n1]--; deg[e.n2]--;
        changed = true;
      }
    }
  }
  return alive;
}

/**
 * Percorre as faces do grafo planar. Cada face é uma sequência de meias-arestas
 * com o interior à esquerda (sentido anti-horário no plano matemático).
 * Apenas faces limitadas (área > 0) são retornadas.
 */
export function findFaces(g: Graph): HalfEdge[][] {
  const alive = activeEdges(g);
  const out: HalfEdge[][] = g.nodes.map(() => []);
  for (const i of alive) {
    const e = g.edges[i];
    out[e.n1].push({ edge: i, from: e.n1, to: e.n2 });
    out[e.n2].push({ edge: i, from: e.n2, to: e.n1 });
  }
  const ang = (h: HalfEdge) => Math.atan2(g.nodes[h.to][1] - g.nodes[h.from][1], g.nodes[h.to][0] - g.nodes[h.from][0]);
  out.forEach((l) => l.sort((a, b) => ang(a) - ang(b)));

  const visited = new Set<string>();
  const key = (h: HalfEdge) => `${h.edge}:${h.from}`;
  const faces: HalfEdge[][] = [];
  for (const list of out) {
    for (const start of list) {
      if (visited.has(key(start))) continue;
      const face: HalfEdge[] = [];
      let h = start;
      let guard = g.edges.length * 2 + 2;
      while (!visited.has(key(h)) && guard-- > 0) {
        visited.add(key(h));
        face.push(h);
        const around = out[h.to];
        const twin = around.findIndex((x) => x.edge === h.edge);
        h = around[(twin - 1 + around.length) % around.length];
      }
      if (signedArea(face.map((x) => g.nodes[x.from])) > TOL * TOL) faces.push(face);
    }
  }
  return faces;
}
