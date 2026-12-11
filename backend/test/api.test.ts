import { emptyPlan, rectangleWalls } from '@archiverse/geometry';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { makeCtx } from './ctx';

const ORIGIN = 'http://localhost:5173';
const setup = async () => { const ctx = await makeCtx(); return { ...ctx, app: createApp(ctx.repo) }; };
const cookies = (res: request.Response) => (res.headers['set-cookie'] as unknown as string[]) ?? [];

async function signup(app: Awaited<ReturnType<typeof setup>>['app'], email = 'ana@example.com') {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({ name: 'Ana', email, password: 'senha-segura-1' });
  expect(res.status).toBe(201);
  return agent;
}
const planWithRoom = () => { const p = emptyPlan(); p.floors[0].walls = rectangleWalls(0, 0, 5, 4); return p; };

describe('autenticação', () => {
  it('registro entrega cookies httpOnly e nenhum token no corpo', async () => {
    const { app } = await setup();
    const res = await request(app).post('/api/auth/register').send({ name: 'Ana', email: 'a@b.co', password: 'senha-segura-1' });
    expect(res.status).toBe(201);
    expect(JSON.stringify(res.body)).not.toMatch(/token|jwt|eyJ/i);
    const c = cookies(res);
    expect(c.find((x) => x.startsWith('av_at='))).toMatch(/HttpOnly.*SameSite=Lax|SameSite=Lax.*HttpOnly/);
    expect(c.find((x) => x.startsWith('av_rt='))).toMatch(/Path=\/api\/auth/);
    expect(c.every((x) => /HttpOnly/.test(x))).toBe(true);
  });
  it('rejeita e-mail repetido (409), senha curta (422) e e-mail inválido', async () => {
    const { app } = await setup();
    await signup(app);
    expect((await request(app).post('/api/auth/register').send({ name: 'X', email: 'ana@example.com', password: 'senha-segura-1' })).status).toBe(409);
    expect((await request(app).post('/api/auth/register').send({ name: 'X', email: 'b@b.co', password: 'curta' })).status).toBe(422);
    expect((await request(app).post('/api/auth/register').send({ name: 'X', email: 'nao-e-email', password: 'senha-segura-1' })).status).toBe(422);
  });
  it('login: mesma resposta para senha errada e e-mail inexistente', async () => {
    const { app } = await setup();
    await signup(app);
    const a = await request(app).post('/api/auth/login').send({ email: 'ana@example.com', password: 'errada-errada' });
    const b = await request(app).post('/api/auth/login').send({ email: 'ninguem@example.com', password: 'errada-errada' });
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(a.body).toEqual(b.body);
  });
  it('/me com cookie funciona; sem cookie e com token expirado dão 401', async () => {
    const { app } = await setup();
    const agent = await signup(app);
    const me = (await agent.get('/api/auth/me')).body.user;
    expect(me.email).toBe('ana@example.com');
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    const expired = jwt.sign({ sub: me.id }, process.env.JWT_SECRET!, { expiresIn: -10 });
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expired}`)).status).toBe(401);
  });
  it('refresh rotaciona o token; o antigo não vale mais', async () => {
    const { app } = await setup();
    const reg = await request(app).post('/api/auth/register').send({ name: 'A', email: 'r@b.co', password: 'senha-segura-1' });
    const oldCookies = cookies(reg);
    const r1 = await request(app).post('/api/auth/refresh').set('Cookie', oldCookies);
    expect(r1.status).toBe(200);
    expect(cookies(r1).some((c) => c.startsWith('av_rt='))).toBe(true);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', oldCookies)).status).toBe(401);
  });
  it('reuso tardio de refresh revoga todas as sessões; reuso imediato (duas abas) não', async () => {
    const { app, backdateRevocations, allRevoked } = await setup();
    const reg = await request(app).post('/api/auth/register').send({ name: 'A', email: 'r2@b.co', password: 'senha-segura-1' });
    const first = cookies(reg);
    const fresh = cookies(await request(app).post('/api/auth/refresh').set('Cookie', first));
    // reuso imediato: 401 mas a sessão nova continua válida
    await request(app).post('/api/auth/refresh').set('Cookie', first);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', fresh)).status).toBe(200);
    // reuso tardio: simulamos que a revogação foi há 1 minuto
    await backdateRevocations(60_000);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', first)).status).toBe(401);
    expect(await allRevoked()).toBe(true);
  });
  it('logout revoga o refresh token e limpa cookies', async () => {
    const { app } = await setup();
    const reg = await request(app).post('/api/auth/register').send({ name: 'A', email: 'l@b.co', password: 'senha-segura-1' });
    const c = cookies(reg);
    const out = await request(app).post('/api/auth/logout').set('Cookie', c);
    expect(out.status).toBe(204);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', c)).status).toBe(401);
  });
  it('bloqueia mutações com Origin não permitido (CSRF)', async () => {
    const { app } = await setup();
    const agent = await signup(app);
    expect((await agent.post('/api/projects').set('Origin', 'https://evil.example').send({ name: 'x' })).status).toBe(403);
    expect((await agent.post('/api/projects').set('Origin', ORIGIN).send({ name: 'x' })).status).toBe(201);
  });
});

describe('projetos', () => {
  it('exige autenticação', async () => {
    const { app } = await setup();
    expect((await request(app).get('/api/projects')).status).toBe(401);
  });
  it('cria com plano v2 vazio e lista só os próprios', async () => {
    const { app } = await setup();
    const ana = await signup(app), bia = await signup(app, 'bia@example.com');
    const r = await ana.post('/api/projects').send({ name: 'Casa' });
    expect(r.body.project.plan.schemaVersion).toBe(2);
    expect(r.body.project.revision).toBe(1);
    expect((await ana.get('/api/projects')).body.projects).toHaveLength(1);
    expect((await bia.get('/api/projects')).body.projects).toHaveLength(0);
  });
  it('projeto de outro usuário é 404 em TODAS as rotas', async () => {
    const { app } = await setup();
    const ana = await signup(app), bia = await signup(app, 'bia@example.com');
    const id = (await ana.post('/api/projects').send({ name: 'Privado' })).body.project.id;
    const plan = emptyPlan();
    const tries = [
      bia.get(`/api/projects/${id}`),
      bia.put(`/api/projects/${id}`).send({ plan, baseRevision: 1 }),
      bia.patch(`/api/projects/${id}`).send({ name: 'invadido' }),
      bia.post(`/api/projects/${id}/duplicate`),
      bia.get(`/api/projects/${id}/versions`),
      bia.post(`/api/projects/${id}/versions`).send({}),
      bia.get(`/api/projects/${id}/versions/1`),
      bia.post(`/api/projects/${id}/versions/1/restore`).send({ baseRevision: 1 }),
      bia.delete(`/api/projects/${id}`),
    ];
    for (const res of await Promise.all(tries)) expect(res.status).toBe(404);
    expect((await ana.get(`/api/projects/${id}`)).body.project.name).toBe('Privado'); // intacto
  });
  it('PUT valida o schema (422) mas aceita problemas geométricos devolvendo issues', async () => {
    const { app } = await setup();
    const ana = await signup(app);
    const id = (await ana.post('/api/projects').send({ name: 'P' })).body.project.id;
    const bad = emptyPlan(); (bad.floors[0].walls as unknown[]) = [{ id: 'x', a: [0, 0], b: [1, 1], thickness: 9, height: 2.8 }];
    expect((await ana.put(`/api/projects/${id}`).send({ plan: bad, baseRevision: 1 })).status).toBe(422);
    expect((await ana.put(`/api/projects/${id}`).send({ plan: emptyPlan() })).status).toBe(422); // sem baseRevision

    const p = planWithRoom();
    const w = p.floors[0].walls[0];
    p.floors[0].openings = [{ id: 'o1', wallId: w.id, type: 'door', offset: 0.1, width: 0.9, height: 2.1, sill: 0 }]; // fora da parede
    const ok = await ana.put(`/api/projects/${id}`).send({ plan: p, baseRevision: 1 });
    expect(ok.status).toBe(200);
    expect(ok.body.issues.some((i: { code: string }) => i.code === 'opening-out-of-wall')).toBe(true);
    expect(ok.body.summary).toMatchObject({ floors: 1, walls: 4, rooms: 1 });
    expect(ok.body.summary.interiorArea).toBeCloseTo(4.85 * 3.85, 3);
    expect(ok.body.project.revision).toBe(2);
  });
  it('migra plano v1 ao salvar e ao ler', async () => {
    const { app, setPlan, getPlan } = await setup();
    const ana = await signup(app);
    const id = (await ana.post('/api/projects').send({ name: 'Legado' })).body.project.id;
    const v1 = { schemaVersion: 1, unit: 'm', walls: planWithRoom().floors[0].walls, openings: [] };
    await setPlan(id, v1); // simula linha antiga no banco
    const got = await ana.get(`/api/projects/${id}`);
    expect(got.body.project.plan.schemaVersion).toBe(2);
    expect(got.body.project.plan.floors[0].walls).toHaveLength(4);
    expect((await ana.put(`/api/projects/${id}`).send({ plan: v1, baseRevision: 1 })).status).toBe(200);
    expect(await getPlan(id)).toMatchObject({ schemaVersion: 2 });
  });
  it('rejeita schemaVersion futuro com 422', async () => {
    const { app } = await setup();
    const ana = await signup(app);
    const id = (await ana.post('/api/projects').send({ name: 'P' })).body.project.id;
    expect((await ana.put(`/api/projects/${id}`).send({ plan: { ...emptyPlan(), schemaVersion: 9 }, baseRevision: 1 })).status).toBe(422);
  });
  it('renomeia, duplica e exclui', async () => {
    const { app } = await setup();
    const ana = await signup(app);
    const id = (await ana.post('/api/projects').send({ name: 'A' })).body.project.id;
    expect((await ana.patch(`/api/projects/${id}`).send({ name: 'B' })).body.project.name).toBe('B');
    const dup = await ana.post(`/api/projects/${id}/duplicate`);
    expect(dup.body.project.name).toBe('B (cópia)');
    expect((await ana.delete(`/api/projects/${id}`)).status).toBe(204);
    expect((await ana.get('/api/projects')).body.projects).toHaveLength(1);
  });
});

describe('concorrência e versões', () => {
  it('salvar com revisão velha dá 409 com a revisão atual', async () => {
    const { app } = await setup();
    const ana = await signup(app);
    const id = (await ana.post('/api/projects').send({ name: 'P' })).body.project.id;
    expect((await ana.put(`/api/projects/${id}`).send({ plan: planWithRoom(), baseRevision: 1 })).body.project.revision).toBe(2);
    const stale = await ana.put(`/api/projects/${id}`).send({ plan: emptyPlan(), baseRevision: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ code: 'revision_conflict', currentRevision: 2 });
    expect((await ana.get(`/api/projects/${id}`)).body.project.plan.floors[0].walls).toHaveLength(4); // não foi sobrescrito
  });
  it('duas gravações simultâneas com a mesma base: uma vence, a outra recebe 409', async () => {
    const { app } = await setup();
    const ana = await signup(app);
    const id = (await ana.post('/api/projects').send({ name: 'P' })).body.project.id;
    const rs = await Promise.all([1, 2, 3, 4].map(() => ana.put(`/api/projects/${id}`).send({ plan: planWithRoom(), baseRevision: 1 })));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
  });
  it('versões: automática na criação, snapshot manual numerado, restaurar guarda o estado atual', async () => {
    const { app } = await setup();
    const ana = await signup(app);
    const id = (await ana.post('/api/projects').send({ name: 'P' })).body.project.id;
    expect((await ana.get(`/api/projects/${id}/versions`)).body.versions.map((v: { number: number }) => v.number)).toEqual([1]);

    await ana.put(`/api/projects/${id}`).send({ plan: planWithRoom(), baseRevision: 1 }); // dentro de 10 min: sem nova versão automática
    expect((await ana.get(`/api/projects/${id}/versions`)).body.versions).toHaveLength(1);

    const snap = await ana.post(`/api/projects/${id}/versions`).send({ note: 'com sala' });
    expect(snap.body.version).toMatchObject({ number: 2, note: 'com sala', auto: false });

    await ana.put(`/api/projects/${id}`).send({ plan: emptyPlan(), baseRevision: 2 });
    const restored = await ana.post(`/api/projects/${id}/versions/2/restore`).send({ baseRevision: 3 });
    expect(restored.status).toBe(200);
    expect(restored.body.project.plan.floors[0].walls).toHaveLength(4);
    expect(restored.body.project.revision).toBe(4);
    const list = (await ana.get(`/api/projects/${id}/versions`)).body.versions;
    expect(list.map((v: { number: number }) => v.number)).toEqual([3, 2, 1]);
    expect(list[0].note).toBe('Antes de restaurar v2');
    // o estado vazio que existia antes de restaurar continua recuperável
    expect((await ana.get(`/api/projects/${id}/versions/3`)).body.version.plan.floors[0].walls).toHaveLength(0);
  });
  it('restaurar com revisão velha → 409; versão inexistente → 404', async () => {
    const { app } = await setup();
    const ana = await signup(app);
    const id = (await ana.post('/api/projects').send({ name: 'P' })).body.project.id;
    expect((await ana.post(`/api/projects/${id}/versions/1/restore`).send({ baseRevision: 7 })).status).toBe(409);
    expect((await ana.post(`/api/projects/${id}/versions/99/restore`).send({ baseRevision: 1 })).status).toBe(404);
  });
});

describe('operação', () => {
  it('health: 200 com banco ok, 503 quando o banco cai', async () => {
    const mem = await setup();
    expect((await request(mem.app).get('/api/health')).body).toEqual({ ok: true, db: true });
    mem.repo.ping = async () => { throw new Error('down'); };
    const down = await request(mem.app).get('/api/health');
    expect(down.status).toBe(503);
    expect(down.body).toEqual({ ok: false, db: false });
  });
  it('JSON malformado → 400; rota inexistente → 404', async () => {
    const { app } = await setup();
    expect((await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{oops')).status).toBe(400);
    expect((await request(app).get('/api/nada')).status).toBe(404);
  });
});
