import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { HttpError } from '../errors';

export interface AuthedRequest extends Request { userId: string }

export const signToken = (userId: string) => jwt.sign({ sub: userId }, config.JWT_SECRET, { expiresIn: '7d' });

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return next(new HttpError(401, 'Autenticação necessária'));
  try {
    const p = jwt.verify(h.slice(7), config.JWT_SECRET) as jwt.JwtPayload;
    if (typeof p.sub !== 'string') throw new Error('sub');
    (req as AuthedRequest).userId = p.sub;
    next();
  } catch {
    next(new HttpError(401, 'Token inválido ou expirado'));
  }
}
