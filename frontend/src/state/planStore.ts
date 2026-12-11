import { Floor, Plan, addFloorAbove, emptyPlan, mapFloor, rectangleWalls } from '@archiverse/geometry';

export interface PlanState {
  plan: Plan;
  floorId: string;
  past: Plan[];
  /** Plano de partida de um arraste em andamento (alterações transitórias não entram no histórico). */
  base: Plan | null;
  dirty: boolean;
  /** Revisão do servidor sobre a qual `plan` foi baseado (0 no modo local). */
  revision: number;
}

export type Action =
  | { type: 'load'; plan: Plan; revision?: number }
  | { type: 'saved'; plan: Plan; revision: number }
  | { type: 'rebase'; revision: number } // conflito: manter minhas alterações sobre a revisão atual do servidor
  | { type: 'setFloor'; id: string }
  | { type: 'addFloor' }
  | { type: 'removeFloor'; id: string }
  | { type: 'floor'; fn: (f: Floor) => Floor } // edição confirmada no pavimento ativo
  | { type: 'drag'; fn: (f: Floor) => Floor } // edição transitória, sempre calculada a partir de `base`
  | { type: 'endDrag' }
  | { type: 'cancelDrag' }
  | { type: 'room'; w: number; d: number }
  | { type: 'clear' }
  | { type: 'undo' };

export const initialState = (plan: Plan = emptyPlan(), revision = 0): PlanState => ({ plan, floorId: plan.floors[0].id, past: [], base: null, dirty: false, revision });

const MAX_HISTORY = 100;
const commit = (s: PlanState, plan: Plan): PlanState => (plan === s.plan ? s : { ...s, plan, past: [...s.past.slice(-(MAX_HISTORY - 1)), s.plan], dirty: true });
export const activeFloor = (s: Pick<PlanState, 'plan' | 'floorId'>) => s.plan.floors.find((f) => f.id === s.floorId) ?? s.plan.floors[0];

export function reducer(s: PlanState, a: Action): PlanState {
  switch (a.type) {
    case 'load': return initialState(a.plan, a.revision ?? 0);
    case 'saved': return { ...s, revision: a.revision, dirty: s.plan !== a.plan }; // editou durante o salvamento ⇒ continua sujo
    case 'rebase': return { ...s, revision: a.revision, dirty: true };
    case 'setFloor': return s.plan.floors.some((f) => f.id === a.id) ? { ...s, floorId: a.id } : s;
    case 'addFloor': {
      const plan = addFloorAbove(s.plan);
      return { ...commit(s, plan), floorId: plan.floors[plan.floors.length - 1].id };
    }
    case 'removeFloor': {
      if (s.plan.floors.length < 2) return s;
      const plan = { ...s.plan, floors: s.plan.floors.filter((f) => f.id !== a.id) };
      return { ...commit(s, plan), floorId: s.floorId === a.id ? plan.floors[0].id : s.floorId };
    }
    case 'floor': return commit(s, mapFloor(s.plan, s.floorId, a.fn));
    case 'drag': {
      const base = s.base ?? s.plan;
      return { ...s, base, plan: mapFloor(base, s.floorId, a.fn) };
    }
    case 'endDrag': {
      if (!s.base) return s;
      const { base } = s;
      return s.plan === base ? { ...s, base: null } : { ...s, base: null, past: [...s.past.slice(-(MAX_HISTORY - 1)), base], dirty: true };
    }
    case 'cancelDrag': return s.base ? { ...s, plan: s.base, base: null } : s;
    case 'room':
      return commit(s, mapFloor(s.plan, s.floorId, (f) => {
        const ref = f.walls[0];
        const shift = f.walls.length ? 1 + Math.max(...f.walls.flatMap((w) => [w.a[0], w.b[0]])) : 1;
        return { ...f, walls: [...f.walls, ...rectangleWalls(shift, 1, a.w, a.d, ref?.thickness ?? 0.15, ref?.height ?? 2.8)] };
      }));
    case 'clear': return commit(s, mapFloor(s.plan, s.floorId, (f) => ({ ...f, walls: [], openings: [], objects: [] })));
    case 'undo': {
      if (s.base) return s;
      const prev = s.past[s.past.length - 1];
      if (!prev) return s;
      const floorId = prev.floors.some((f) => f.id === s.floorId) ? s.floorId : prev.floors[0].id;
      return { ...s, plan: prev, floorId, past: s.past.slice(0, -1), dirty: true };
    }
  }
}
