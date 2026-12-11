import { describe, expect, it } from 'vitest';
import {
  FloorPlan, PlanMigrationError, Wall, addFloorAbove, analyzeFloorPlan, clampOpenings, emptyPlan, migratePlan,
  moveNode, patchWall, setWallLength, signedArea, translateWall, wallLength,
} from '../src';

let n = 0;
const wall = (a: [number, number], b: [number, number], t = 0.15): Wall => ({ id: `v${n++}`, a, b, thickness: t, height: 2.8 });
const sq = (x: number, y: number, s: number): Wall[] => {
  const P: [number, number][] = [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
  return P.map((p, i) => wall(p, P[(i + 1) % 4]));
};
const fp = (walls: Wall[], openings: FloorPlan['openings'] = []): FloorPlan => ({ walls, openings });

describe('migratePlan', () => {
  const v1 = { schemaVersion: 1, unit: 'm', walls: [{ id: 'a', a: [0, 0], b: [3, 0], thickness: 0.15, height: 2.8 }], openings: [] };
  it('v1 → v2 move paredes para o pavimento térreo', () => {
    const p = migratePlan(v1);
    expect(p.schemaVersion).toBe(2);
    expect(p.floors).toHaveLength(1);
    expect(p.floors[0]).toMatchObject({ elevation: 0, floorMaterial: 'wood', objects: [] });
    expect(p.floors[0].walls[0].id).toBe('a');
  });
  it('aceita v1 sem schemaVersion e é idempotente em v2', () => {
    const { schemaVersion, ...legacy } = v1;
    const p = migratePlan(legacy);
    expect(migratePlan(p)).toEqual(p);
  });
  it('rejeita versão futura, lixo e planos inválidos', () => {
    expect(() => migratePlan({ ...v1, schemaVersion: 3 })).toThrow(PlanMigrationError);
    expect(() => migratePlan('x')).toThrow(PlanMigrationError);
    expect(() => migratePlan({ ...v1, schemaVersion: 0 })).toThrow(PlanMigrationError);
    expect(() => migratePlan({ ...v1, walls: [{ id: 'a', a: [0, 0], b: [3, 0], thickness: 9, height: 2.8 }] })).toThrow();
  });
  it('rejeita ids de pavimento repetidos', () => {
    const p = emptyPlan();
    expect(() => migratePlan({ ...p, floors: [p.floors[0], p.floors[0]] })).toThrow();
  });
});

describe('furos (pátios e ilhas)', () => {
  const a = analyzeFloorPlan(fp([...sq(0, 0, 10), ...sq(4, 4, 2)]));
  it('detecta cômodo externo com furo e cômodo interno', () => {
    expect(a.rooms).toHaveLength(2);
    const outer = a.rooms.find((r) => r.holes.length === 1)!;
    expect(outer).toBeDefined();
    expect(a.rooms.find((r) => r !== outer)!.holes).toHaveLength(0);
  });
  it('área do cômodo externo desconta a ilha', () => {
    const outer = a.rooms.find((r) => r.holes.length)!;
    expect(outer.area).toBeCloseTo(100 - 4, 6);
    expect(outer.interiorArea).toBeCloseTo(9.85 * 9.85 - 2.15 * 2.15, 6);
  });
  it('cômodo interno mantém sua área', () => {
    const inner = a.rooms.find((r) => !r.holes.length)!;
    expect(inner.area).toBeCloseTo(4, 6);
    expect(inner.interiorArea).toBeCloseTo(1.85 * 1.85, 6);
  });
  it('cômodos lado a lado não viram furos', () => {
    const b = analyzeFloorPlan(fp([...sq(0, 0, 3), ...sq(5, 0, 3)]));
    expect(b.rooms.every((r) => r.holes.length === 0)).toBe(true);
  });
});

describe('desempenho', () => {
  it('grade 15×15 de cômodos (~480 paredes) analisa em < 1,5 s', () => {
    const walls: Wall[] = [];
    for (let i = 0; i <= 15; i++) {
      walls.push(wall([0, i * 3], [45, i * 3]));
      walls.push(wall([i * 3, 0], [i * 3, 45]));
    }
    const t0 = performance.now();
    const a = analyzeFloorPlan(fp(walls));
    expect(performance.now() - t0).toBeLessThan(1500);
    expect(a.rooms).toHaveLength(225);
  });
});

describe('operações de edição', () => {
  const room = () => fp(sq(0, 0, 4));
  it('moveNode arrasta paredes ligadas e preserva cômodo fechado', () => {
    const f = moveNode(room(), [4, 4], [6, 5]);
    const a = analyzeFloorPlan(f);
    expect(a.rooms).toHaveLength(1);
    expect(a.rooms[0].area).toBeGreaterThan(16);
  });
  it('translateWall estica as vizinhas', () => {
    const f = room();
    const out = translateWall(f, f.walls[1].id, [1, 0]); // parede direita
    expect(out.walls[1].a[0]).toBe(5);
    expect(analyzeFloorPlan(out).rooms[0].area).toBeCloseTo(20, 6);
  });
  it('setWallLength altera o comprimento e mantém o contorno fechado', () => {
    const f = room();
    const out = setWallLength(f, f.walls[0].id, 6);
    expect(wallLength(out.walls[0])).toBeCloseTo(6, 6);
    expect(analyzeFloorPlan(out).rooms).toHaveLength(1);
    expect(setWallLength(f, f.walls[0].id, 0.05)).toBe(f);
  });
  it('encurtar uma parede reposiciona a abertura dentro dela', () => {
    const f = room();
    const withDoor = { ...f, openings: [{ id: 'd', wallId: f.walls[0].id, type: 'door' as const, offset: 3.5, width: 0.9, height: 2.1, sill: 0 }] };
    const out = setWallLength(withDoor, f.walls[0].id, 2);
    expect(out.openings[0].offset).toBeLessThanOrEqual(2 - 0.45 - 0.15 + 1e-9);
    expect(analyzeFloorPlan(out).issues.filter((i) => i.severity === 'error')).toEqual([]);
  });
  it('patchWall muda só a parede escolhida', () => {
    const f = room();
    const out = patchWall(f, f.walls[2].id, { thickness: 0.3, color: '#cfe0e8' });
    expect(out.walls.map((w) => w.thickness)).toEqual([0.15, 0.15, 0.3, 0.15]);
    expect(out.walls[2].color).toBe('#cfe0e8');
  });
  it('clampOpenings não mexe em aberturas válidas', () => {
    const f = room();
    const g = { ...f, openings: [{ id: 'd', wallId: f.walls[0].id, type: 'door' as const, offset: 2, width: 0.9, height: 2.1, sill: 0 }] };
    expect(clampOpenings(g)).toEqual(g);
  });
  it('addFloorAbove empilha com elevação = altura + laje', () => {
    const p = emptyPlan();
    p.floors[0].walls = sq(0, 0, 4);
    const q = addFloorAbove(p);
    expect(q.floors).toHaveLength(2);
    expect(q.floors[1].elevation).toBeCloseTo(3.0, 6);
    expect(migratePlan(q)).toEqual(q);
  });
});

describe('integridade 3D', () => {
  it('furo: sólidos e contorno do cômodo externo continuam consistentes', () => {
    const a = analyzeFloorPlan(fp([...sq(0, 0, 10), ...sq(4, 4, 2)]));
    const walls = a.solids.reduce((s, x) => s + Math.abs(signedArea(x.footprint)), 0);
    expect(walls).toBeCloseTo(10.15 * 10.15 - 9.85 * 9.85 + (2.15 * 2.15 - 1.85 * 1.85), 6);
  });
});
