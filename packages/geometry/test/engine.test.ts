import { describe, expect, it } from 'vitest';
import {
  FloorPlan, PlanSchema, Wall, analyzeFloorPlan, emptyPlan, hasErrors, makeOpening, nearestWall,
  polygonCentroid, segmentIntersection, signedArea, snapPoint,
} from '../src';

const T = 0.15, H = 2.8;
let n = 0;
const wall = (a: [number, number], b: [number, number], t = T): Wall => ({ id: `w${n++}`, a, b, thickness: t, height: H });
const poly = (pts: [number, number][], t = T): Wall[] => pts.map((p, i) => wall(p, pts[(i + 1) % pts.length], t));
const plan = (walls: Wall[], openings: FloorPlan['openings'] = []): FloorPlan => ({ walls, openings });
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('vetores', () => {
  it('interseção de segmentos', () => {
    expect(segmentIntersection([0, 0], [2, 2], [0, 2], [2, 0])).toEqual({ t: 0.5, u: 0.5 });
    expect(segmentIntersection([0, 0], [1, 0], [0, 1], [1, 1])).toBeNull();
  });
  it('área e centróide', () => {
    const sq: [number, number][] = [[0, 0], [2, 0], [2, 2], [0, 2]];
    expect(signedArea(sq)).toBe(4);
    expect(polygonCentroid(sq)).toEqual([1, 1]);
  });
});

describe('cômodo retangular', () => {
  const a = analyzeFloorPlan(plan(poly([[0, 0], [5, 0], [5, 4], [0, 4]])));
  it('detecta um cômodo', () => expect(a.rooms).toHaveLength(1));
  it('área entre eixos, perímetro e área interna', () => {
    const r = a.rooms[0];
    expect(r.area).toBeCloseTo(20, 6);
    expect(r.perimeter).toBeCloseTo(18, 6);
    expect(r.interiorArea).toBeCloseTo(4.85 * 3.85, 6);
  });
  it('junções esquadrejadas: soma das paredes = área externa − interna', () => {
    const total = sum(a.solids.map((s) => Math.abs(signedArea(s.footprint))));
    expect(total).toBeCloseTo(5.15 * 4.15 - 4.85 * 3.85, 6);
  });
  it('sem problemas', () => expect(a.issues).toEqual([]));
});

describe('múltiplos cômodos', () => {
  it('divisória em T gera 2 cômodos', () => {
    const w = [...poly([[0, 0], [4, 0], [4, 3], [0, 3]]), wall([2, 0], [2, 3])];
    const a = analyzeFloorPlan(plan(w));
    expect(a.rooms).toHaveLength(2);
    for (const r of a.rooms) {
      expect(r.area).toBeCloseTo(6, 6);
      expect(r.interiorArea).toBeCloseTo(1.85 * 2.85, 6);
    }
    expect(a.graph.edges).toHaveLength(7); // superior e inferior divididas em 2 + 2 laterais + divisória
  });
  it('divisória fora de esquadro (parede passando por dentro) também divide', () => {
    const w = [...poly([[0, 0], [4, 0], [4, 3], [0, 3]]), wall([2, -1], [2, 4])];
    expect(analyzeFloorPlan(plan(w)).rooms).toHaveLength(2);
  });
  it('cruzamento em + gera 4 cômodos', () => {
    const w = [...poly([[0, 0], [4, 0], [4, 4], [0, 4]]), wall([0, 2], [4, 2]), wall([2, 0], [2, 4])];
    const a = analyzeFloorPlan(plan(w));
    expect(a.rooms).toHaveLength(4);
    for (const r of a.rooms) expect(r.interiorArea).toBeCloseTo(1.85 * 1.85, 6);
  });
  it('dois cômodos desconectados', () => {
    const w = [...poly([[0, 0], [2, 0], [2, 2], [0, 2]]), ...poly([[5, 0], [8, 0], [8, 2], [5, 2]])];
    expect(analyzeFloorPlan(plan(w)).rooms).toHaveLength(2);
  });
  it('formato em L: área interna pela fórmula dos cantos', () => {
    const a = analyzeFloorPlan(plan(poly([[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]])));
    expect(a.rooms).toHaveLength(1);
    expect(a.rooms[0].area).toBeCloseTo(12, 6);
    // A − t·P/2 + t²(convexos − reflexos)/4 = 12 − 1.2 + 0.0225
    expect(a.rooms[0].interiorArea).toBeCloseTo(10.8225, 6);
  });
  it('ids de cômodo são estáveis', () => {
    const w = poly([[0, 0], [5, 0], [5, 4], [0, 4]]);
    expect(analyzeFloorPlan(plan(w)).rooms[0].id).toBe(analyzeFloorPlan(plan(w)).rooms[0].id);
  });
});

describe('casos abertos e pendentes', () => {
  it('contorno aberto não gera cômodo', () => {
    const a = analyzeFloorPlan(plan([wall([0, 0], [4, 0]), wall([4, 0], [4, 3]), wall([4, 3], [0, 3])]));
    expect(a.rooms).toHaveLength(0);
  });
  it('parede pendente é ignorada com aviso', () => {
    const w = [...poly([[0, 0], [4, 0], [4, 4], [0, 4]]), wall([4, 2], [6, 2])];
    const a = analyzeFloorPlan(plan(w));
    expect(a.rooms).toHaveLength(1);
    expect(a.issues.some((i) => i.code === 'dangling-wall')).toBe(true);
    expect(a.solids).toHaveLength(a.graph.edges.length);
  });
  it('extremidades quase coincidentes (<1 mm) são fundidas', () => {
    const w = [wall([0, 0], [4, 0]), wall([4.0004, 0], [4, 3]), wall([4, 3], [0, 3]), wall([0, 3], [0, 0.0004])];
    expect(analyzeFloorPlan(plan(w)).rooms).toHaveLength(1);
  });
  it('parede duplicada não cria cômodo extra', () => {
    const w = [...poly([[0, 0], [4, 0], [4, 3], [0, 3]]), wall([0, 0], [4, 0])];
    expect(analyzeFloorPlan(plan(w)).rooms).toHaveLength(1);
  });
});

describe('aberturas', () => {
  const base = () => poly([[0, 0], [5, 0], [5, 4], [0, 4]]);
  const op = (wallId: string, offset: number, type: 'door' | 'window' = 'door', extra = {}) =>
    ({ id: `o${n++}`, wallId, type, offset, width: type === 'door' ? 0.9 : 1.2, height: type === 'door' ? 2.1 : 1.1, sill: type === 'door' ? 0 : 0.9, ...extra });

  it('porta válida abre vão: volume = prisma − vão', () => {
    const w = base();
    const a = analyzeFloorPlan(plan(w, [op(w[0].id, 2.5)]));
    expect(a.issues).toEqual([]);
    const s = a.solids.find((x) => x.wallId === w[0].id)!;
    const vol = sum(s.pieces.map((p) => Math.abs(signedArea(p.polygon)) * (p.y1 - p.y0)));
    expect(vol).toBeCloseTo(Math.abs(signedArea(s.footprint)) * H - 0.9 * T * 2.1, 6);
  });
  it('janela mantém peitoril e verga: volume = prisma − vão', () => {
    const w = base();
    const a = analyzeFloorPlan(plan(w, [op(w[0].id, 2.5, 'window')]));
    const s = a.solids.find((x) => x.wallId === w[0].id)!;
    const vol = sum(s.pieces.map((p) => Math.abs(signedArea(p.polygon)) * (p.y1 - p.y0)));
    expect(vol).toBeCloseTo(Math.abs(signedArea(s.footprint)) * H - 1.2 * T * 1.1, 6);
  });
  it('abertura além do comprimento é erro', () => {
    const w = base();
    const a = analyzeFloorPlan(plan(w, [op(w[0].id, 4.9)]));
    expect(a.issues.map((i) => i.code)).toContain('opening-out-of-wall');
    expect(hasErrors(a)).toBe(true);
  });
  it('abertura sobreposta é erro', () => {
    const w = base();
    const a = analyzeFloorPlan(plan(w, [op(w[0].id, 2), op(w[0].id, 2.5, 'window')]));
    expect(a.issues.map((i) => i.code)).toContain('opening-overlap');
  });
  it('abertura sobre uma junção em T é erro', () => {
    const w = [...base(), wall([2.5, 0], [2.5, 4])];
    const a = analyzeFloorPlan(plan(w, [op(w[0].id, 2.5)]));
    expect(a.issues.map((i) => i.code)).toContain('opening-near-junction');
  });
  it('abertura em parede dividida usa o deslocamento original', () => {
    const w = [...base(), wall([2.5, 0], [2.5, 4])];
    const a = analyzeFloorPlan(plan(w, [op(w[0].id, 4)]));
    expect(a.issues).toEqual([]);
    expect(a.openings[0].center[0]).toBeCloseTo(4, 6);
  });
  it('abertura mais alta que a parede é erro', () => {
    const w = base();
    const a = analyzeFloorPlan(plan(w, [op(w[0].id, 2.5, 'window', { sill: 2.5 })]));
    expect(a.issues.map((i) => i.code)).toContain('opening-too-tall');
  });
});

describe('schema e edição', () => {
  it('valida e rejeita planos inválidos', () => {
    const withWalls = (walls: unknown[]) => { const p = emptyPlan(); return { ...p, floors: [{ ...p.floors[0], walls }] }; };
    expect(PlanSchema.safeParse(emptyPlan()).success).toBe(true);
    expect(PlanSchema.safeParse(withWalls([{ id: 'x', a: [0, 0], b: [NaN, 1], thickness: 0.15, height: 2.8 }])).success).toBe(false);
    expect(PlanSchema.safeParse(withWalls([{ id: 'x', a: [0, 0], b: [1, 1], thickness: 5, height: 2.8 }])).success).toBe(false);
  });
  it('snap em extremidade e na grade', () => {
    const p = plan([wall([0, 0], [4, 0])]);
    expect(snapPoint(p, [4.1, 0.05])).toEqual([4, 0]);
    expect(snapPoint(p, [1.234, 2.678])).toEqual([1.2, 2.7]);
  });
  it('parede mais próxima e abertura posicionada', () => {
    const w = wall([0, 0], [4, 0]);
    const hit = nearestWall(plan([w]), [1, 0.1])!;
    expect(hit.offset).toBeCloseTo(1, 6);
    expect(makeOpening(w, 0.1, 'door').offset).toBeGreaterThanOrEqual(0.6);
  });
});
