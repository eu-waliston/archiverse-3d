import { Prisma, PrismaClient } from '@prisma/client';
import { ConflictError, ProjectRec, Repo } from './repo';

const MAX_AUTO_VERSIONS = 200;
const J = (v: unknown) => v as Prisma.InputJsonValue;
const meta = { id: true, name: true, status: true, revision: true, createdAt: true, updatedAt: true } as const;

export function createPrismaRepo(prisma: PrismaClient): Repo {
  /** O UPDATE do contador toma o lock da linha do projeto: números de versão nunca colidem. */
  async function addVersion(tx: Prisma.TransactionClient, projectId: string, plan: unknown, o: { auto: boolean; note?: string | null }) {
    const { versionSeq } = await tx.project.update({ where: { id: projectId }, data: { versionSeq: { increment: 1 } }, select: { versionSeq: true } });
    return tx.projectVersion.create({ data: { projectId, number: versionSeq, plan: J(plan), auto: o.auto, note: o.note ?? null }, select: { number: true, note: true, auto: true, createdAt: true } });
  }
  async function prune(tx: Prisma.TransactionClient, projectId: string) {
    const old = await tx.projectVersion.findMany({ where: { projectId, auto: true }, orderBy: { number: 'desc' }, skip: MAX_AUTO_VERSIONS, select: { id: true } });
    if (old.length) await tx.projectVersion.deleteMany({ where: { id: { in: old.map((v) => v.id) } } });
  }
  const owns = (id: string, ownerId: string) => ({ id, ownerId });

  return {
    ping: async () => { await prisma.$queryRaw`SELECT 1`; },
    users: {
      create: (data) => prisma.user.create({ data }),
      byEmail: (email) => prisma.user.findUnique({ where: { email } }),
      byId: (id) => prisma.user.findUnique({ where: { id } }),
    },
    tokens: {
      create: (data) => prisma.refreshToken.create({ data }),
      byHash: (tokenHash) => prisma.refreshToken.findUnique({ where: { tokenHash } }),
      revoke: async (id) => { await prisma.refreshToken.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } }); },
      revokeAllForUser: async (userId) => { await prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }); },
    },
    projects: {
      list: (ownerId) => prisma.project.findMany({ where: { ownerId }, orderBy: { updatedAt: 'desc' }, select: meta }),
      get: (id, ownerId) => prisma.project.findFirst({ where: owns(id, ownerId) }) as Promise<ProjectRec | null>,
      create: (ownerId, name, plan) =>
        prisma.project.create({ data: { ownerId, name, plan: J(plan), versionSeq: 1, versions: { create: { number: 1, plan: J(plan), note: 'Criação', auto: true } } } }) as Promise<ProjectRec>,
      savePlan: (id, ownerId, plan, baseRevision, autoMs) =>
        prisma.$transaction(async (tx) => {
          const r = await tx.project.updateMany({ where: { ...owns(id, ownerId), revision: baseRevision }, data: { plan: J(plan), revision: { increment: 1 } } });
          if (r.count === 0) {
            const cur = await tx.project.findFirst({ where: owns(id, ownerId), select: { revision: true } });
            if (!cur) return null;
            throw new ConflictError(cur.revision);
          }
          const last = await tx.projectVersion.findFirst({ where: { projectId: id }, orderBy: { number: 'desc' }, select: { createdAt: true } });
          if (!last || Date.now() - last.createdAt.getTime() >= autoMs) {
            await addVersion(tx, id, plan, { auto: true });
            await prune(tx, id);
          }
          return (await tx.project.findUniqueOrThrow({ where: { id } })) as ProjectRec;
        }),
      update: async (id, ownerId, data) => {
        const r = await prisma.project.updateMany({ where: owns(id, ownerId), data });
        return r.count ? prisma.project.findUnique({ where: { id }, select: meta }) : null;
      },
      remove: async (id, ownerId) => (await prisma.project.deleteMany({ where: owns(id, ownerId) })).count > 0,
      versions: async (id, ownerId) => {
        if (!(await prisma.project.findFirst({ where: owns(id, ownerId), select: { id: true } }))) return null;
        return prisma.projectVersion.findMany({ where: { projectId: id }, orderBy: { number: 'desc' }, take: 100, select: { number: true, note: true, auto: true, createdAt: true } });
      },
      version: async (id, ownerId, n) => {
        if (!(await prisma.project.findFirst({ where: owns(id, ownerId), select: { id: true } }))) return null;
        return prisma.projectVersion.findUnique({ where: { projectId_number: { projectId: id, number: n } }, select: { number: true, note: true, auto: true, createdAt: true, plan: true } });
      },
      snapshot: (id, ownerId, note) =>
        prisma.$transaction(async (tx) => {
          const p = await tx.project.findFirst({ where: owns(id, ownerId), select: { plan: true } });
          return p ? addVersion(tx, id, p.plan, { auto: false, note }) : null;
        }),
      restore: (id, ownerId, n, baseRevision) =>
        prisma.$transaction(async (tx) => {
          const cur = await tx.project.findFirst({ where: owns(id, ownerId) });
          if (!cur) return null;
          if (cur.revision !== baseRevision) throw new ConflictError(cur.revision);
          const v = await tx.projectVersion.findUnique({ where: { projectId_number: { projectId: id, number: n } } });
          if (!v) return null;
          await addVersion(tx, id, cur.plan, { auto: true, note: `Antes de restaurar v${n}` });
          const r = await tx.project.updateMany({ where: { id, revision: baseRevision }, data: { plan: J(v.plan), revision: { increment: 1 } } });
          if (r.count === 0) throw new ConflictError(baseRevision + 1);
          return (await tx.project.findUniqueOrThrow({ where: { id } })) as ProjectRec;
        }),
    },
  };
}
