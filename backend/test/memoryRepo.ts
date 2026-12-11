import { randomUUID } from 'node:crypto';
import { ConflictError, ProjectRec, Repo, TokenRec, UserRec, VersionRec } from '../src/repo';

/** Implementação em memória do contrato `Repo`, com a mesma semântica (propriedade, revisão, versões). */
export function createMemoryRepo() {
  const users: UserRec[] = [];
  const tokens: TokenRec[] = [];
  const projects = new Map<string, ProjectRec & { versionSeq: number; versions: VersionRec[] }>();
  const mine = (id: string, ownerId: string) => { const p = projects.get(id); return p && p.ownerId === ownerId ? p : null; };
  const meta = (p: ProjectRec) => ({ id: p.id, name: p.name, status: p.status, revision: p.revision, createdAt: p.createdAt, updatedAt: p.updatedAt });
  const pub = (p: ProjectRec & { versionSeq: number; versions: VersionRec[] }): ProjectRec => { const { versionSeq, versions, ...r } = p; return { ...r }; };
  const addVersion = (p: { versionSeq: number; versions: VersionRec[] }, plan: unknown, auto: boolean, note: string | null) => {
    const v: VersionRec = { number: ++p.versionSeq, plan: structuredClone(plan), auto, note, createdAt: new Date() };
    p.versions.push(v);
    return v;
  };
  const vm = ({ number, note, auto, createdAt }: VersionRec) => ({ number, note, auto, createdAt });

  const repo: Repo = {
    ping: async () => {},
    users: {
      create: async (d) => { const u = { id: randomUUID(), createdAt: new Date(), ...d }; users.push(u); return u; },
      byEmail: async (e) => users.find((u) => u.email === e) ?? null,
      byId: async (id) => users.find((u) => u.id === id) ?? null,
    },
    tokens: {
      create: async (d) => { const t = { id: randomUUID(), revokedAt: null, ...d }; tokens.push(t); return t; },
      byHash: async (h) => tokens.find((t) => t.tokenHash === h) ?? null,
      revoke: async (id) => { const t = tokens.find((x) => x.id === id); if (t && !t.revokedAt) t.revokedAt = new Date(); },
      revokeAllForUser: async (uid) => { for (const t of tokens) if (t.userId === uid && !t.revokedAt) t.revokedAt = new Date(); },
    },
    projects: {
      list: async (o) => [...projects.values()].filter((p) => p.ownerId === o).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).map(meta),
      get: async (id, o) => { const p = mine(id, o); return p ? pub(p) : null; },
      create: async (ownerId, name, plan) => {
        const now = new Date();
        const p = { id: randomUUID(), ownerId, name, status: 'draft', plan: structuredClone(plan), revision: 1, createdAt: now, updatedAt: now, versionSeq: 0, versions: [] as VersionRec[] };
        addVersion(p, plan, true, 'Criação');
        projects.set(p.id, p);
        return pub(p);
      },
      savePlan: async (id, o, plan, base, autoMs) => {
        const p = mine(id, o); if (!p) return null;
        if (p.revision !== base) throw new ConflictError(p.revision);
        p.plan = structuredClone(plan); p.revision++; p.updatedAt = new Date();
        const last = p.versions[p.versions.length - 1];
        if (!last || Date.now() - last.createdAt.getTime() >= autoMs) addVersion(p, plan, true, null);
        return pub(p);
      },
      update: async (id, o, d) => { const p = mine(id, o); if (!p) return null; Object.assign(p, d, { updatedAt: new Date() }); return meta(p); },
      remove: async (id, o) => (mine(id, o) ? projects.delete(id) : false),
      versions: async (id, o) => { const p = mine(id, o); return p ? [...p.versions].reverse().map(vm) : null; },
      version: async (id, o, n) => { const v = mine(id, o)?.versions.find((x) => x.number === n); return v ?? null; },
      snapshot: async (id, o, note) => { const p = mine(id, o); return p ? vm(addVersion(p, p.plan, false, note ?? null)) : null; },
      restore: async (id, o, n, base) => {
        const p = mine(id, o); if (!p) return null;
        if (p.revision !== base) throw new ConflictError(p.revision);
        const v = p.versions.find((x) => x.number === n); if (!v) return null;
        addVersion(p, p.plan, true, `Antes de restaurar v${n}`);
        p.plan = structuredClone(v.plan); p.revision++; p.updatedAt = new Date();
        return pub(p);
      },
    },
  };
  return { repo, users, tokens, projects };
}
