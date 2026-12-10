import type { FloorPlan, Issue } from '@archiverse/geometry';

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';
const KEY = 'archiverse:token';
export const token = {
  get: () => { try { return localStorage.getItem(KEY); } catch { return null; } },
  set: (t: string | null) => { try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch { /* ignore */ } },
};

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const t = token.get();
  const res = await fetch(BASE + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}), ...init.headers },
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Erro ${res.status}`);
  return data as T;
}

export interface ProjectMeta { id: string; name: string; status: string; updatedAt: string }
export interface VersionMeta { number: number; note: string | null; auto: boolean; createdAt: string }
type Auth = { token: string; user: { id: string; name: string; email: string } };

export const api = {
  register: (name: string, email: string, password: string) => req<Auth>('/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password }) }),
  login: (email: string, password: string) => req<Auth>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  list: () => req<{ projects: ProjectMeta[] }>('/projects'),
  create: (name: string) => req<{ project: ProjectMeta & { plan: FloorPlan } }>('/projects', { method: 'POST', body: JSON.stringify({ name }) }),
  get: (id: string) => req<{ project: ProjectMeta & { plan: FloorPlan } }>(`/projects/${id}`),
  save: (id: string, plan: FloorPlan) => req<{ issues: Issue[] }>(`/projects/${id}`, { method: 'PUT', body: JSON.stringify({ plan }) }),
  rename: (id: string, name: string) => req(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
  remove: (id: string) => req<void>(`/projects/${id}`, { method: 'DELETE' }),
  duplicate: (id: string) => req(`/projects/${id}/duplicate`, { method: 'POST' }),
  versions: (id: string) => req<{ versions: VersionMeta[] }>(`/projects/${id}/versions`),
  snapshot: (id: string, note?: string) => req(`/projects/${id}/versions`, { method: 'POST', body: JSON.stringify({ note }) }),
  restore: (id: string, n: number) => req<{ project: { plan: FloorPlan } }>(`/projects/${id}/versions/${n}/restore`, { method: 'POST' }),
};
