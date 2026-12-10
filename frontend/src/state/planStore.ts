import { FloorPlan, Opening, Wall, emptyPlan, rectangleWalls } from '@archiverse/geometry';

export interface PlanState { plan: FloorPlan; past: FloorPlan[]; dirty: boolean }

export type Action =
  | { type: 'load'; plan: FloorPlan }
  | { type: 'addWall'; wall: Wall }
  | { type: 'addOpening'; opening: Opening }
  | { type: 'removeWall'; id: string }
  | { type: 'removeOpening'; id: string }
  | { type: 'room'; w: number; d: number }
  | { type: 'dims'; thickness?: number; height?: number }
  | { type: 'clear' }
  | { type: 'undo' };

export const initialState = (plan: FloorPlan = emptyPlan()): PlanState => ({ plan, past: [], dirty: false });

const commit = (s: PlanState, plan: FloorPlan): PlanState => ({ plan, past: [...s.past.slice(-99), s.plan], dirty: true });

export function reducer(s: PlanState, a: Action): PlanState {
  const p = s.plan;
  switch (a.type) {
    case 'load': return initialState(a.plan);
    case 'addWall': return commit(s, { ...p, walls: [...p.walls, a.wall] });
    case 'addOpening': return commit(s, { ...p, openings: [...p.openings, a.opening] });
    case 'removeWall': return commit(s, { ...p, walls: p.walls.filter((w) => w.id !== a.id), openings: p.openings.filter((o) => o.wallId !== a.id) });
    case 'removeOpening': return commit(s, { ...p, openings: p.openings.filter((o) => o.id !== a.id) });
    case 'room': {
      const t = p.walls[0]?.thickness ?? 0.15, h = p.walls[0]?.height ?? 2.8;
      return commit(s, { ...p, walls: [...p.walls, ...rectangleWalls(1 + (p.walls.length ? 0.5 : 0), 1, a.w, a.d, t, h)] });
    }
    case 'dims': return commit(s, { ...p, walls: p.walls.map((w) => ({ ...w, thickness: a.thickness ?? w.thickness, height: a.height ?? w.height })) });
    case 'clear': return commit(s, { ...p, walls: [], openings: [] });
    case 'undo': {
      const prev = s.past[s.past.length - 1];
      return prev ? { plan: prev, past: s.past.slice(0, -1), dirty: true } : s;
    }
  }
}
