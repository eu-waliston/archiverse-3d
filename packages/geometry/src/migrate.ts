import { Plan, PlanSchema, emptyFloor } from './schema';

export const CURRENT_SCHEMA_VERSION = 2;

export class PlanMigrationError extends Error {
  constructor(message: string) { super(message); this.name = 'PlanMigrationError'; }
}

type Doc = Record<string, unknown>;

/** v1 (paredes e aberturas soltas) → v2 (lista de pavimentos). */
function v1ToV2(d: Doc): Doc {
  return {
    schemaVersion: 2,
    unit: d.unit ?? 'm',
    floors: [{ ...emptyFloor(), walls: d.walls ?? [], openings: d.openings ?? [] }],
  };
}

const steps: Record<number, (d: Doc) => Doc> = { 1: v1ToV2 };

/**
 * Leva qualquer versão persistida até o formato atual e valida.
 * Todo novo `schemaVersion` exige: um passo em `steps` + um teste de migração.
 */
export function migratePlan(raw: unknown): Plan {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new PlanMigrationError('Plano inválido: esperado um objeto.');
  let doc = raw as Doc;
  const raw0 = doc.schemaVersion ?? 1;
  if (typeof raw0 !== 'number' || !Number.isInteger(raw0) || raw0 < 1) throw new PlanMigrationError('schemaVersion inválido.');
  let v: number = raw0;
  if (v > CURRENT_SCHEMA_VERSION) throw new PlanMigrationError(`Plano na versão ${v}; esta aplicação suporta até ${CURRENT_SCHEMA_VERSION}.`);
  while (v < CURRENT_SCHEMA_VERSION) {
    doc = steps[v](doc);
    v += 1;
  }
  return PlanSchema.parse(doc);
}
