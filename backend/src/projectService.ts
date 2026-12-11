import { analyzePlan, migratePlan } from '@archiverse/geometry';

export const AUTO_VERSION_INTERVAL_MS = 10 * 60_000;

/**
 * Migra para o schema atual e valida estruturalmente (erro ⇒ 422, bloqueia).
 * Problemas geométricos voltam como `issues` e NÃO bloqueiam: durante a edição o plano passa por estados parciais.
 */
export function validatePlan(input: unknown) {
  const plan = migratePlan(input);
  const results = analyzePlan(plan);
  const issues = results.flatMap((r) => r.analysis.issues.map((i) => ({ ...i, floorId: r.floorId })));
  const rooms = results.flatMap((r) => r.analysis.rooms);
  return {
    plan,
    issues,
    summary: {
      floors: plan.floors.length,
      walls: plan.floors.reduce((s, f) => s + f.walls.length, 0),
      openings: plan.floors.reduce((s, f) => s + f.openings.length, 0),
      objects: plan.floors.reduce((s, f) => s + f.objects.length, 0),
      rooms: rooms.length,
      interiorArea: +rooms.reduce((s, r) => s + r.interiorArea, 0).toFixed(3),
    },
  };
}
