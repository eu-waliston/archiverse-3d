/** Contrato de acesso a dados. Implementações: prismaRepo (produção) e memoryRepo (testes). */
export interface UserRec { id: string; email: string; name: string; passwordHash: string; createdAt: Date }
export interface TokenRec { id: string; userId: string; tokenHash: string; expiresAt: Date; revokedAt: Date | null }
export interface ProjectMeta { id: string; name: string; status: string; revision: number; createdAt: Date; updatedAt: Date }
export interface ProjectRec extends ProjectMeta { ownerId: string; plan: unknown }
export interface VersionMeta { number: number; note: string | null; auto: boolean; createdAt: Date }
export interface VersionRec extends VersionMeta { plan: unknown }

/** Outro cliente salvou antes: o chamador deve recarregar (ou sobrescrever de propósito). */
export class ConflictError extends Error {
  constructor(public currentRevision: number) { super('Projeto alterado em outro lugar'); }
}

export interface Repo {
  ping(): Promise<void>;
  users: {
    create(d: { email: string; name: string; passwordHash: string }): Promise<UserRec>;
    byEmail(email: string): Promise<UserRec | null>;
    byId(id: string): Promise<UserRec | null>;
  };
  tokens: {
    create(d: { userId: string; tokenHash: string; expiresAt: Date }): Promise<TokenRec>;
    byHash(hash: string): Promise<TokenRec | null>;
    revoke(id: string): Promise<void>;
    revokeAllForUser(userId: string): Promise<void>;
  };
  /** Toda operação recebe `ownerId`; projeto de outro usuário é indistinguível de inexistente (null). */
  projects: {
    list(ownerId: string): Promise<ProjectMeta[]>;
    get(id: string, ownerId: string): Promise<ProjectRec | null>;
    create(ownerId: string, name: string, plan: unknown): Promise<ProjectRec>;
    /** Lança ConflictError se `baseRevision` não é a revisão atual. Cria versão automática se a última for antiga. */
    savePlan(id: string, ownerId: string, plan: unknown, baseRevision: number, autoVersionMs: number): Promise<ProjectRec | null>;
    update(id: string, ownerId: string, d: { name?: string; status?: string }): Promise<ProjectMeta | null>;
    remove(id: string, ownerId: string): Promise<boolean>;
    versions(id: string, ownerId: string): Promise<VersionMeta[] | null>;
    version(id: string, ownerId: string, n: number): Promise<VersionRec | null>;
    snapshot(id: string, ownerId: string, note?: string): Promise<VersionMeta | null>;
    /** Grava antes um snapshot do estado atual; lança ConflictError se `baseRevision` não confere. */
    restore(id: string, ownerId: string, n: number, baseRevision: number): Promise<ProjectRec | null>;
  };
}
