import { FloorPlan } from '@archiverse/geometry';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { ah } from '../errors';
import { AuthedRequest, requireAuth } from '../middleware/auth';
import { createProject, ownedProject, restoreVersion, savePlan, snapshot, validatePlan } from '../projectService';

const Name = z.string().trim().min(1).max(120);
const uid = (req: unknown) => (req as AuthedRequest).userId;
const meta = (p: { id: string; name: string; status: string; createdAt: Date; updatedAt: Date }) =>
  ({ id: p.id, name: p.name, status: p.status, createdAt: p.createdAt, updatedAt: p.updatedAt });

export const projectsRouter = Router();
projectsRouter.use(requireAuth);

projectsRouter.get('/', ah(async (req, res) => {
  const list = await prisma.project.findMany({ where: { ownerId: uid(req) }, orderBy: { updatedAt: 'desc' }, select: { id: true, name: true, status: true, createdAt: true, updatedAt: true } });
  res.json({ projects: list });
}));

projectsRouter.post('/', ah(async (req, res) => {
  const body = z.object({ name: Name, plan: z.unknown().optional() }).parse(req.body);
  const v = body.plan ? validatePlan(body.plan) : null;
  const p = await createProject(uid(req), body.name, v?.plan);
  res.status(201).json({ project: { ...meta(p), plan: p.plan }, issues: v?.issues ?? [] });
}));

projectsRouter.get('/:id', ah(async (req, res) => {
  const p = await ownedProject(req.params.id, uid(req));
  res.json({ project: { ...meta(p), plan: p.plan } });
}));

projectsRouter.put('/:id', ah(async (req, res) => {
  await ownedProject(req.params.id, uid(req));
  const { plan } = z.object({ plan: z.unknown() }).parse(req.body);
  const v = validatePlan(plan);
  const p = await savePlan(req.params.id, v.plan);
  res.json({ project: meta(p), issues: v.issues, summary: v.summary });
}));

projectsRouter.patch('/:id', ah(async (req, res) => {
  await ownedProject(req.params.id, uid(req));
  const data = z.object({ name: Name.optional(), status: z.enum(['draft', 'active', 'archived']).optional() }).parse(req.body);
  res.json({ project: meta(await prisma.project.update({ where: { id: req.params.id }, data })) });
}));

projectsRouter.delete('/:id', ah(async (req, res) => {
  await ownedProject(req.params.id, uid(req));
  await prisma.project.delete({ where: { id: req.params.id } });
  res.status(204).end();
}));

projectsRouter.post('/:id/duplicate', ah(async (req, res) => {
  const src = await ownedProject(req.params.id, uid(req));
  const copy = await createProject(uid(req), `${src.name} (cópia)`, src.plan as unknown as FloorPlan);
  res.status(201).json({ project: meta(copy) });
}));

projectsRouter.get('/:id/versions', ah(async (req, res) => {
  await ownedProject(req.params.id, uid(req));
  const versions = await prisma.projectVersion.findMany({ where: { projectId: req.params.id }, orderBy: { number: 'desc' }, take: 100, select: { number: true, note: true, auto: true, createdAt: true } });
  res.json({ versions });
}));

projectsRouter.post('/:id/versions', ah(async (req, res) => {
  const p = await ownedProject(req.params.id, uid(req));
  const { note } = z.object({ note: z.string().trim().max(200).optional() }).parse(req.body ?? {});
  const v = await snapshot(p.id, validatePlan(p.plan).plan, note);
  res.status(201).json({ version: { number: v.number, note: v.note, auto: v.auto, createdAt: v.createdAt } });
}));

projectsRouter.get('/:id/versions/:n', ah(async (req, res) => {
  await ownedProject(req.params.id, uid(req));
  const v = await prisma.projectVersion.findUnique({ where: { projectId_number: { projectId: req.params.id, number: z.coerce.number().int().parse(req.params.n) } } });
  if (!v) return res.status(404).json({ error: 'Versão não encontrada' });
  res.json({ version: { number: v.number, note: v.note, auto: v.auto, createdAt: v.createdAt, plan: v.plan } });
}));

projectsRouter.post('/:id/versions/:n/restore', ah(async (req, res) => {
  await ownedProject(req.params.id, uid(req));
  const p = await restoreVersion(req.params.id, z.coerce.number().int().parse(req.params.n));
  res.json({ project: { ...meta(p), plan: p.plan } });
}));
