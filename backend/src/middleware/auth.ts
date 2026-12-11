import { createHash, randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { HttpError } from '../errors';
import type { Repo } from '../repo';

export const AT_COOKIE = 'av_at';
export const RT_COOKIE = 'av_rt';
export const RT_PATH = '/api/auth';
export interface AuthedRequest extends Request { userId: string }

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
const base = { httpOnly: true, sameSite: 'lax' as const, secure: config.COOKIE_SECURE };

/** Emite access token (curto, JWT) e refresh token (longo, opaco, guardado só como hash) em cookies httpOnly. */
export async function issueSession(res: Response, repo: Repo, userId: string) {
  const access = jwt.sign({ sub: userId }, config.JWT_SECRET, { expiresIn: config.ACCESS_TTL_SECONDS });
  const refresh = randomBytes(32).toString('base64url');
  const refreshMs = config.REFRESH_TTL_DAYS * 86_400_000;
  await repo.tokens.create({ userId, tokenHash: hashToken(refresh), expiresAt: new Date(Date.now() + refreshMs) });
  res.cookie(AT_COOKIE, access, { ...base, path: '/', maxAge: config.ACCESS_TTL_SECONDS * 1000 });
  res.cookie(RT_COOKIE, refresh, { ...base, path: RT_PATH, maxAge: refreshMs });
}

export function clearSession(res: Response) {
  res.clearCookie(AT_COOKIE, { ...base, path: '/' });
  res.clearCookie(RT_COOKIE, { ...base, path: RT_PATH });
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : undefined;
  const token: string | undefined = req.cookies?.[AT_COOKIE] ?? bearer;
  if (!token) return next(new HttpError(401, 'Autenticação necessária'));
  try {
    const p = jwt.verify(token, config.JWT_SECRET) as jwt.JwtPayload;
    if (typeof p.sub !== 'string') throw new Error('sub');
    (req as AuthedRequest).userId = p.sub;
    next();
  } catch {
    next(new HttpError(401, 'Token inválido ou expirado'));
  }
}

/** Defesa extra contra CSRF: requisições que mudam estado só passam se o Origin (quando presente) for permitido. */
export function originGuard(allowed: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const o = req.headers.origin;
    if (o && !allowed.includes(o)) return next(new HttpError(403, 'Origem não permitida'));
    next();
  };
}
