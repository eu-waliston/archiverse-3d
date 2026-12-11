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
export interface Face { half: HalfEdge[]; area: number; component: number }

/** Componente conexa (por arestas ativas) de cada nó; -1 para nós isolados/pendentes. */
export function componentsOf(g: Graph, alive = activeEdges(g)): number[] {
  const parent = g.nodes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (const i of alive) parent[find(g.edges[i].n1)] = find(g.edges[i].n2);
  const used = new Set<number>();
  for (const i of alive) { used.add(g.edges[i].n1); used.add(g.edges[i].n2); }
  return g.nodes.map((_, i) => (used.has(i) ? find(i) : -1));
}

export function findFaces(g: Graph): HalfEdge[][] {
  return findAllFaces(g).filter((f) => f.area > TOL * TOL).map((f) => f.half);
}

/** Todas as faces, inclusive a face externa (área negativa) de cada componente. */
export function findAllFaces(g: Graph): Face[] {
  const alive = activeEdges(g);
  const comp = componentsOf(g, alive);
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
  const faces: Face[] = [];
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
      faces.push({ half: face, area: signedArea(face.map((x) => g.nodes[x.from])), component: comp[face[0].from] });
    }
  }
  return faces;
}
