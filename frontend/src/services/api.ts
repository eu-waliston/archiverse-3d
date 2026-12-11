import type { Issue, Plan } from '@archiverse/geometry';

// Cookies httpOnly: o JS nunca vê nem guarda tokens. Em dev o Vite faz proxy de /api → backend.
const BASE = import.meta.env.VITE_API_URL ?? '/api';

export class ApiError extends Error {
  constructor(public status: number, message: string, public body: Record<string, unknown> = {}) { super(message); }
  get isConflict() { return this.status === 409 && this.body.code === 'revision_conflict'; }
  get currentRevision() { return Number(this.body.currentRevision ?? 0); }
}

const NO_RETRY = new Set(['/auth/refresh', '/auth/login', '/auth/register', '/auth/logout']);
const send = (path: string, init: RequestInit = {}) =>
  fetch(BASE + path, { credentials: 'include', ...init, headers: { 'Content-Type': 'application/json', ...init.headers } });

let refreshing: Promise<boolean> | null = null;
/** Uma única renovação por vez, mesmo com várias requisições recebendo 401 ao mesmo tempo. */
const refresh = () => (refreshing ??= send('/auth/refresh', { method: 'POST' }).then((r) => r.ok).catch(() => false).finally(() => { refreshing = null; }));

async function req<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const res = await send(path, init);
  if (res.status === 401 && retry && !NO_RETRY.has(path) && (await refresh())) return req<T>(path, init, false);
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (body as { error?: string }).error ?? `Erro ${res.status}`, body as Record<string, unknown>);
  return body as T;
}

export interface User { id: string; name: string; email: string }
export interface ProjectMeta { id: string; name: string; status: string; revision: number; updatedAt: string }
export interface VersionMeta { number: number; note: string | null; auto: boolean; createdAt: string }
type Full = ProjectMeta & { plan: Plan };
const json = (b: unknown) => JSON.stringify(b);

export const api = {
  me: () => req<{ user: User }>('/auth/me').then((r) => r.user).catch(() => null),
  register: (name: string, email: string, password: string) => req<{ user: User }>('/auth/register', { method: 'POST', body: json({ name, email, password }) }),
  login: (email: string, password: string) => req<{ user: User }>('/auth/login', { method: 'POST', body: json({ email, password }) }),
  logout: () => req<void>('/auth/logout', { method: 'POST' }),
  list: () => req<{ projects: ProjectMeta[] }>('/projects'),
  create: (name: string) => req<{ project: Full }>('/projects', { method: 'POST', body: json({ name }) }),
  get: (id: string) => req<{ project: Full }>(`/projects/${id}`),
  save: (id: string, plan: Plan, baseRevision: number) => req<{ project: ProjectMeta; issues: Issue[] }>(`/projects/${id}`, { method: 'PUT', body: json({ plan, baseRevision }) }),
  rename: (id: string, name: string) => req(`/projects/${id}`, { method: 'PATCH', body: json({ name }) }),
  remove: (id: string) => req<void>(`/projects/${id}`, { method: 'DELETE' }),
  duplicate: (id: string) => req(`/projects/${id}/duplicate`, { method: 'POST' }),
  versions: (id: string) => req<{ versions: VersionMeta[] }>(`/projects/${id}/versions`),
  snapshot: (id: string, note?: string) => req(`/projects/${id}/versions`, { method: 'POST', body: json({ note }) }),
  restore: (id: string, n: number, baseRevision: number) => req<{ project: Full }>(`/projects/${id}/versions/${n}/restore`, { method: 'POST', body: json({ baseRevision }) }),
  /** Último salvamento ao fechar a aba: `keepalive` deixa a requisição terminar após a página descarregar. */
  saveOnExit: (id: string, plan: Plan, baseRevision: number) => {
    try { void fetch(`${BASE}/projects/${id}`, { method: 'PUT', credentials: 'include', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: json({ plan, baseRevision }) }); } catch { /* melhor esforço */ }
  },
};
