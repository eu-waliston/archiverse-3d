import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config';
import { ah, HttpError } from '../errors';
import { AuthedRequest, RT_COOKIE, clearSession, hashToken, issueSession, requireAuth } from '../middleware/auth';
import type { Repo } from '../repo';

const Register = z.object({ name: z.string().trim().min(1).max(80), email: z.string().trim().toLowerCase().email(), password: z.string().min(8).max(128) });
const Login = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(128) });
const pub = (u: { id: string; email: string; name: string }) => ({ id: u.id, email: u.email, name: u.name });
/** Dois refresh simultâneos (duas abas) não devem ser tratados como roubo de token. */
const REUSE_GRACE_MS = 10_000;

export function authRouter(repo: Repo) {
  const r = Router();
  r.use(rateLimit({ windowMs: 15 * 60_000, limit: config.AUTH_RATE_LIMIT, standardHeaders: true, legacyHeaders: false }));

  r.post('/register', ah(async (req, res) => {
    const { name, email, password } = Register.parse(req.body);
    if (await repo.users.byEmail(email)) throw new HttpError(409, 'E-mail já cadastrado');
    const user = await repo.users.create({ name, email, passwordHash: await bcrypt.hash(password, 12) });
    await issueSession(res, repo, user.id);
    res.status(201).json({ user: pub(user) });
  }));

  r.post('/login', ah(async (req, res) => {
    const { email, password } = Login.parse(req.body);
    const user = await repo.users.byEmail(email);
    // Mesma resposta para e-mail inexistente e senha errada (evita enumeração de contas).
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(401, 'Credenciais inválidas');
    await issueSession(res, repo, user.id);
    res.json({ user: pub(user) });
  }));

  r.post('/refresh', ah(async (req, res) => {
    const raw: string | undefined = req.cookies?.[RT_COOKIE];
    if (!raw) throw new HttpError(401, 'Sem sessão');
    const rec = await repo.tokens.byHash(hashToken(raw));
    if (!rec) { clearSession(res); throw new HttpError(401, 'Sessão inválida'); }
    if (rec.revokedAt) {
      if (Date.now() - rec.revokedAt.getTime() > REUSE_GRACE_MS) await repo.tokens.revokeAllForUser(rec.userId); // reuso tardio = possível roubo
      clearSession(res);
      throw new HttpError(401, 'Sessão encerrada');
    }
    if (rec.expiresAt.getTime() < Date.now()) { clearSession(res); throw new HttpError(401, 'Sessão expirada'); }
    const user = await repo.users.byId(rec.userId);
    if (!user) { clearSession(res); throw new HttpError(401, 'Usuário não encontrado'); }
    await repo.tokens.revoke(rec.id); // rotação: cada refresh token vale uma única vez
    await issueSession(res, repo, user.id);
    res.json({ user: pub(user) });
  }));

  r.post('/logout', ah(async (req, res) => {
    const raw: string | undefined = req.cookies?.[RT_COOKIE];
    const rec = raw ? await repo.tokens.byHash(hashToken(raw)) : null;
    if (rec) await repo.tokens.revoke(rec.id);
    clearSession(res);
    res.status(204).end();
  }));

  r.get('/me', requireAuth, ah(async (req, res) => {
    const user = await repo.users.byId((req as AuthedRequest).userId);
    if (!user) throw new HttpError(401, 'Usuário não encontrado');
    res.json({ user: pub(user) });
  }));
  return r;
}
