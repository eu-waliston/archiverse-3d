import { analyzeFloorPlan, emptyPlan, FloorPlan, FloorPlanSchema } from '@archiverse/geometry';
import { Prisma } from '@prisma/client';
import { prisma } from './db';
import { HttpError } from './errors';

/** Versão automática no máximo a cada 10 minutos de edição. */
export const AUTO_VERSION_INTERVAL_MS = 10 * 60_000;
export const MAX_VERSIONS = 200;

const asJson = (p: FloorPlan) => p as unknown as Prisma.InputJsonValue;

/** Validação estrutural (bloqueia) + análise geométrica (devolvida como avisos, não bloqueia o salvamento). */
export function validatePlan(input: unknown) {
  const plan = FloorPlanSchema.parse(input);
  const a = analyzeFloorPlan(plan);
  return { plan, issues: a.issues, summary: { walls: plan.walls.length, openings: plan.openings.length, rooms: a.rooms.length, interiorArea: +a.rooms.reduce((s, r) => s + r.interiorArea, 0).toFixed(3) } };
}

export async function ownedProject(id: string, ownerId: string) {
  const p = await prisma.project.findFirst({ where: { id, ownerId } });
  if (!p) throw new HttpError(404, 'Projeto não encontrado');
  return p;
}

const nextNumber = async (tx: Prisma.TransactionClient, projectId: string) =>
  ((await tx.projectVersion.aggregate({ where: { projectId }, _max: { number: true } }))._max.number ?? 0) + 1;

async function prune(tx: Prisma.TransactionClient, projectId: string) {
  const old = await tx.projectVersion.findMany({ where: { projectId, auto: true }, orderBy: { number: 'desc' }, skip: MAX_VERSIONS, select: { id: true } });
  if (old.length) await tx.projectVersion.deleteMany({ where: { id: { in: old.map((v) => v.id) } } });
}

export const createProject = (ownerId: string, name: string, plan: FloorPlan = emptyPlan()) =>
  prisma.$transaction(async (tx) => {
    const p = await tx.project.create({ data: { ownerId, name, plan: asJson(plan) } });
    await tx.projectVersion.create({ data: { projectId: p.id, number: 1, plan: asJson(plan), note: 'Criação', auto: true } });
    return p;
  });

export const savePlan = (projectId: string, plan: FloorPlan) =>
  prisma.$transaction(async (tx) => {
    const updated = await tx.project.update({ where: { id: projectId }, data: { plan: asJson(plan) } });
    const last = await tx.projectVersion.findFirst({ where: { projectId }, orderBy: { number: 'desc' } });
    if (!last || Date.now() - last.createdAt.getTime() >= AUTO_VERSION_INTERVAL_MS) {
      await tx.projectVersion.create({ data: { projectId, number: await nextNumber(tx, projectId), plan: asJson(plan), auto: true } });
      await prune(tx, projectId);
    }
    return updated;
  });

export const snapshot = (projectId: string, plan: FloorPlan, note?: string) =>
  prisma.$transaction(async (tx) =>
    tx.projectVersion.create({ data: { projectId, number: await nextNumber(tx, projectId), plan: asJson(plan), note, auto: false } }));

/** Restaurar não apaga o presente: antes grava um snapshot do estado atual. */
export const restoreVersion = (projectId: string, number: number) =>
  prisma.$transaction(async (tx) => {
    const v = await tx.projectVersion.findUnique({ where: { projectId_number: { projectId, number } } });
    if (!v) throw new HttpError(404, 'Versão não encontrada');
    const cur = await tx.project.findUniqueOrThrow({ where: { id: projectId } });
    await tx.projectVersion.create({ data: { projectId, number: await nextNumber(tx, projectId), plan: cur.plan as Prisma.InputJsonValue, note: `Antes de restaurar v${number}`, auto: true } });
    return tx.project.update({ where: { id: projectId }, data: { plan: v.plan as Prisma.InputJsonValue } });
  });
