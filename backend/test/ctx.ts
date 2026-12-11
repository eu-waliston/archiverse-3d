import type { Repo } from '../src/repo';
import { createMemoryRepo } from './memoryRepo';

/** Contexto de teste: repo + utilitários de "bastidor" que existem nas duas implementações. */
export interface Ctx {
  repo: Repo;
  setPlan(id: string, plan: unknown): Promise<void>;
  getPlan(id: string): Promise<any>;
  backdateRevocations(ms: number): Promise<void>;
  allRevoked(): Promise<boolean>;
}

export async function makeCtx(): Promise<Ctx> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    const m = createMemoryRepo();
    return {
      repo: m.repo,
      setPlan: async (id, plan) => { m.projects.get(id)!.plan = plan; },
      getPlan: async (id) => m.projects.get(id)!.plan,
      backdateRevocations: async (ms) => { for (const t of m.tokens) if (t.revokedAt) t.revokedAt = new Date(Date.now() - ms); },
      allRevoked: async () => m.tokens.every((t) => t.revokedAt),
    };
  }
  // Mesma suíte contra o PostgreSQL real (CI ou máquina local com `npm run db:up`).
  const { PrismaClient } = await import('@prisma/client');
  const { createPrismaRepo } = await import('../src/prismaRepo');
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  await prisma.$executeRawUnsafe('TRUNCATE "RefreshToken","ProjectVersion","Project","User" CASCADE');
  return {
    repo: createPrismaRepo(prisma),
    setPlan: async (id, plan) => { await prisma.project.update({ where: { id }, data: { plan: plan as object } }); },
    getPlan: async (id) => (await prisma.project.findUniqueOrThrow({ where: { id } })).plan,
    backdateRevocations: async (ms) => { await prisma.refreshToken.updateMany({ where: { revokedAt: { not: null } }, data: { revokedAt: new Date(Date.now() - ms) } }); },
    allRevoked: async () => (await prisma.refreshToken.count({ where: { revokedAt: null } })) === 0,
  };
}
