import { findAllFaces, HalfEdge, activeEdges } from './faces';
import { Graph, planarize } from './graph';
import { clipPolygonU, computeCorners, edgeFootprint } from './joins';
import type { FloorPlan } from './schema';
import {
  TOL, Vec2, add, dist, lineIntersection, mul, perpL, pointInPolygon, polygonCentroid, polygonPerimeter,
  signedArea, sub, unit,
} from './vec';

export interface Issue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  refId?: string;
}

export interface Room {
  id: string;
  /** Contorno pelos eixos das paredes. */
  polygon: Vec2[];
  /** Contorno interno (face das paredes). */
  interior: Vec2[];
  /** Furos (pátios/ilhas): contornos internos, na face externa das paredes da ilha. */
  holes: Vec2[][];
  area: number; // entre eixos
  interiorArea: number; // útil (já desconta furos)
  perimeter: number;
  interiorPerimeter: number;
  centroid: Vec2;
  edgeIds: string[];
}

export interface WallPiece { polygon: Vec2[]; y0: number; y1: number }
export interface WallSolid { edgeId: string; wallId: string; footprint: Vec2[]; pieces: WallPiece[] }

export interface PlacedOpening {
  id: string;
  type: 'door' | 'window';
  center: Vec2;
  dir: Vec2; // direção da parede (unitário)
  width: number;
  thickness: number;
  valid: boolean;
}

export interface Analysis {
  graph: Graph;
  rooms: Room[];
  solids: WallSolid[];
  openings: PlacedOpening[];
  issues: Issue[];
}

const MIN_END = 0.1; // distância mínima da abertura até a junção
const MIN_PIER = 0.05; // vão mínimo entre aberturas

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
};

/** Polígono interno do cômodo: desloca cada aresta para dentro em metade da espessura. */
export function interiorPolygon(g: Graph, face: HalfEdge[]): Vec2[] {
  const lines = face.map((h) => {
    const a = g.nodes[h.from], b = g.nodes[h.to];
    const d = unit(sub(b, a));
    return { p: add(a, mul(perpL(d), g.edges[h.edge].thickness / 2)), d };
  });
  const n = lines.length;
  return lines.map((cur, i) => {
    const prev = lines[(i - 1 + n) % n];
    return lineIntersection(prev.p, prev.d, cur.p, cur.d) ?? cur.p;
  });
}

export function analyzeFloorPlan(plan: FloorPlan): Analysis {
  const issues: Issue[] = [];

  const ids = new Set<string>();
  for (const w of plan.walls) {
    if (ids.has(w.id)) issues.push({ severity: 'error', code: 'duplicate-wall-id', message: `Id de parede repetido: ${w.id}`, refId: w.id });
    ids.add(w.id);
    if (dist(w.a, w.b) <= TOL) issues.push({ severity: 'warning', code: 'zero-length-wall', message: 'Parede com comprimento nulo ignorada.', refId: w.id });
  }

  const graph = planarize(plan.walls);
  const alive = activeEdges(graph);
  graph.edges.forEach((e, i) => {
    if (!alive.has(i)) issues.push({ severity: 'warning', code: 'dangling-wall', message: 'Parede com extremidade solta não delimita cômodo.', refId: e.wallId });
  });

  // Cômodos (faces positivas) e furos (face externa de componentes aninhados)
  const faces = findAllFaces(graph);
  const drafts = faces.filter((f) => f.area > TOL * TOL).map((f) => {
    const face = f.half;
    const polygon = face.map((h) => graph.nodes[h.from]);
    if (new Set(face.map((h) => h.from)).size !== face.length) {
      issues.push({ severity: 'warning', code: 'complex-face', message: 'Cômodo com paredes internas soltas; a área interna pode ser imprecisa.' });
    }
    const edgeIds = face.map((h) => graph.edges[h.edge].id).sort();
    return {
      id: `room-${hash(edgeIds.join('|'))}`, polygon, interior: interiorPolygon(graph, face), holes: [] as Vec2[][],
      area: f.area, interiorArea: 0, perimeter: polygonPerimeter(polygon), interiorPerimeter: 0,
      centroid: [0, 0] as Vec2, edgeIds, _comp: f.component, _area: f.area,
    };
  });
  for (const f of faces.filter((x) => x.area < -TOL * TOL)) {
    const probe = graph.nodes[f.half[0].from];
    let host: (typeof drafts)[number] | null = null;
    for (const r of drafts) {
      if (r._comp === f.component || !pointInPolygon(probe, r.polygon)) continue;
      if (!host || r._area < host._area) host = r;
    }
    if (host) {
      host.holes.push(interiorPolygon(graph, f.half));
      host.area -= Math.abs(f.area);
    }
  }
  for (const r of drafts) {
    const holeArea = r.holes.reduce((s, h) => s + Math.abs(signedArea(h)), 0);
    r.interiorArea = Math.max(0, signedArea(r.interior) - holeArea);
    r.interiorPerimeter = polygonPerimeter(r.interior) + r.holes.reduce((s, h) => s + polygonPerimeter(h), 0);
    r.centroid = polygonCentroid(r.interior.length ? r.interior : r.polygon);
  }
  const rooms: Room[] = drafts.map(({ _comp, _area, ...r }) => r);

  // Aberturas: mapear para arestas e validar
  const byWall = new Map<string, number[]>();
  graph.edges.forEach((e, i) => byWall.set(e.wallId, [...(byWall.get(e.wallId) ?? []), i]));
  type Mapped = { id: string; edge: number; lo: number; hi: number; o: FloorPlan['openings'][number]; ok: boolean };
  const mapped: Mapped[] = [];
  const wallsById = new Map(plan.walls.map((w) => [w.id, w]));
  for (const o of plan.openings) {
    const w = wallsById.get(o.wallId);
    const edgeIdx = (byWall.get(o.wallId) ?? []).find((i) => o.offset >= graph.edges[i].s0 && o.offset <= graph.edges[i].s1);
    if (!w || edgeIdx === undefined) {
      issues.push({ severity: 'error', code: 'opening-orphan', message: 'Abertura fora de qualquer parede.', refId: o.id });
      continue;
    }
    const e = graph.edges[edgeIdx];
    const lo = o.offset - o.width / 2, hi = o.offset + o.width / 2;
    let ok = true;
    if (lo < e.s0 + MIN_END || hi > e.s1 - MIN_END) {
      ok = false;
      const L = dist(w.a, w.b);
      issues.push({
        severity: 'error',
        code: lo < 0 || hi > L ? 'opening-out-of-wall' : 'opening-near-junction',
        message: lo < 0 || hi > L ? 'Abertura ultrapassa o comprimento da parede.' : 'Abertura muito próxima de uma junção de paredes.',
        refId: o.id,
      });
    } else if (o.sill + o.height > e.height + TOL) {
      ok = false;
      issues.push({ severity: 'error', code: 'opening-too-tall', message: 'Abertura mais alta que a parede.', refId: o.id });
    }
    mapped.push({ id: o.id, edge: edgeIdx, lo: lo - e.s0, hi: hi - e.s0, o, ok });
  }
  const perEdge = new Map<number, Mapped[]>();
  for (const m of mapped) perEdge.set(m.edge, [...(perEdge.get(m.edge) ?? []), m]);
  for (const list of perEdge.values()) {
    list.sort((a, b) => a.lo - b.lo);
    let prev: Mapped | null = null;
    for (const m of list) {
      if (!m.ok) continue;
      if (prev && m.lo < prev.hi + MIN_PIER) {
        m.ok = false;
        issues.push({ severity: 'error', code: 'opening-overlap', message: 'Abertura sobreposta a outra na mesma parede.', refId: m.id });
      } else prev = m;
    }
  }

  // Sólidos 3D
  const corners = computeCorners(graph);
  const solids: WallSolid[] = graph.edges.map((e, i) => {
    const a = graph.nodes[e.n1], b = graph.nodes[e.n2];
    const d = unit(sub(b, a));
    const H = e.height;
    const footprint = edgeFootprint(graph, corners, i);
    const ops = (perEdge.get(i) ?? []).filter((m) => m.ok).sort((p, q) => p.lo - q.lo);
    const pieces: WallPiece[] = [];
    const push = (u0: number, u1: number, y0: number, y1: number) => {
      if (u1 - u0 <= 1e-6 || y1 - y0 <= 1e-6) return;
      const polygon = clipPolygonU(footprint, a, d, u0, u1);
      if (polygon.length >= 3) pieces.push({ polygon, y0, y1 });
    };
    let cur = -Infinity;
    for (const m of ops) {
      push(cur, m.lo, 0, H);
      const top = m.o.sill + m.o.height;
      push(m.lo, m.hi, 0, m.o.sill);
      push(m.lo, m.hi, Math.min(H, top), H);
      cur = m.hi;
    }
    push(cur, Infinity, 0, H);
    return { edgeId: e.id, wallId: e.wallId, footprint, pieces };
  });

  const openings: PlacedOpening[] = mapped.map((m) => {
    const e = graph.edges[m.edge];
    const a = graph.nodes[e.n1], b = graph.nodes[e.n2];
    const d = unit(sub(b, a));
    return { id: m.id, type: m.o.type, center: add(a, mul(d, (m.lo + m.hi) / 2)), dir: d, width: m.o.width, thickness: e.thickness, valid: m.ok };
  });

  return { graph, rooms, solids, openings, issues };
}

/** Atalho para o backend/CI: há algum erro geométrico? */
export const hasErrors = (a: Analysis) => a.issues.some((i) => i.severity === 'error');

/** Analisa todos os pavimentos de uma planta. */
export function analyzePlan(plan: { floors: readonly ({ id: string } & FloorPlan)[] }) {
  return plan.floors.map((f) => ({ floorId: f.id, analysis: analyzeFloorPlan(f) }));
}

