import { emptyPlan } from '@archiverse/geometry';
import { Router } from 'express';
import { z } from 'zod';
import { ah, HttpError } from '../errors';
import { AuthedRequest, requireAuth } from '../middleware/auth';
import { AUTO_VERSION_INTERVAL_MS, validatePlan } from '../projectService';
import type { ProjectMeta, ProjectRec, Repo } from '../repo';

const Name = z.string().trim().min(1).max(120);
const Rev = z.number().int().min(1);
const uid = (req: unknown) => (req as AuthedRequest).userId;
const meta = (p: ProjectMeta) => ({ id: p.id, name: p.name, status: p.status, revision: p.revision, createdAt: p.createdAt, updatedAt: p.updatedAt });
const full = (p: ProjectRec) => ({ ...meta(p), plan: p.plan });
const found = <T>(v: T | null): T => { if (v === null) throw new HttpError(404, 'Projeto não encontrado'); return v; };

export function projectsRouter(repo: Repo) {
  const r = Router();
  r.use(requireAuth);

  r.get('/', ah(async (req, res) => { res.json({ projects: (await repo.projects.list(uid(req))).map(meta) }); }));

  r.post('/', ah(async (req, res) => {
    const body = z.object({ name: Name, plan: z.unknown().optional() }).parse(req.body);
    const v = body.plan ? validatePlan(body.plan) : null;
    const p = await repo.projects.create(uid(req), body.name, v?.plan ?? emptyPlan());
    res.status(201).json({ project: full(p), issues: v?.issues ?? [] });
  }));

  r.get('/:id', ah(async (req, res) => {
    const p = found(await repo.projects.get(req.params.id, uid(req)));
    res.json({ project: full({ ...p, plan: validatePlan(p.plan).plan }) }); // migra planos antigos ao ler
  }));

  r.put('/:id', ah(async (req, res) => {
    const { plan, baseRevision } = z.object({ plan: z.unknown(), baseRevision: Rev }).parse(req.body);
    const v = validatePlan(plan);
    const p = found(await repo.projects.savePlan(req.params.id, uid(req), v.plan, baseRevision, AUTO_VERSION_INTERVAL_MS));
    res.json({ project: meta(p), issues: v.issues, summary: v.summary });
  }));

  r.patch('/:id', ah(async (req, res) => {
    const d = z.object({ name: Name.optional(), status: z.enum(['draft', 'active', 'archived']).optional() }).parse(req.body);
    res.json({ project: meta(found(await repo.projects.update(req.params.id, uid(req), d))) });
  }));

  r.delete('/:id', ah(async (req, res) => {
    if (!(await repo.projects.remove(req.params.id, uid(req)))) throw new HttpError(404, 'Projeto não encontrado');
    res.status(204).end();
  }));

  r.post('/:id/duplicate', ah(async (req, res) => {
    const src = found(await repo.projects.get(req.params.id, uid(req)));
    res.status(201).json({ project: meta(await repo.projects.create(uid(req), `${src.name} (cópia)`, validatePlan(src.plan).plan)) });
  }));

  r.get('/:id/versions', ah(async (req, res) => {
    const versions = await repo.projects.versions(req.params.id, uid(req));
    if (!versions) throw new HttpError(404, 'Projeto não encontrado');
    res.json({ versions });
  }));

  r.post('/:id/versions', ah(async (req, res) => {
    const { note } = z.object({ note: z.string().trim().max(200).optional() }).parse(req.body ?? {});
    const v = found(await repo.projects.snapshot(req.params.id, uid(req), note));
    res.status(201).json({ version: v });
  }));

  r.get('/:id/versions/:n', ah(async (req, res) => {
    const v = await repo.projects.version(req.params.id, uid(req), z.coerce.number().int().parse(req.params.n));
    if (!v) throw new HttpError(404, 'Versão não encontrada');
    res.json({ version: v });
  }));

  r.post('/:id/versions/:n/restore', ah(async (req, res) => {
    const { baseRevision } = z.object({ baseRevision: Rev }).parse(req.body);
    const p = await repo.projects.restore(req.params.id, uid(req), z.coerce.number().int().parse(req.params.n), baseRevision);
    if (!p) throw new HttpError(404, 'Projeto ou versão não encontrados');
    res.json({ project: full({ ...p, plan: validatePlan(p.plan).plan }) });
  }));
  return r;
}
