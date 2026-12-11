import { PlanMigrationError } from '@archiverse/geometry';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError } from 'zod';
import { ConflictError } from './repo';

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) { super(message); }
}

/** Encaminha erros de handlers async para o middleware de erro. */
export const ah = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { fn(req, res, next).catch(next); };

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, details: err.details });
  if (err instanceof ConflictError) return res.status(409).json({ error: err.message, code: 'revision_conflict', currentRevision: err.currentRevision });
  if (err instanceof ZodError) return res.status(422).json({ error: 'Dados inválidos', details: err.flatten() });
  if (err instanceof PlanMigrationError) return res.status(422).json({ error: err.message });
  if (err instanceof SyntaxError && 'body' in err) return res.status(400).json({ error: 'JSON malformado' });
  req.log?.error({ err }, 'erro não tratado');
  return res.status(500).json({ error: 'Erro interno' });
}
