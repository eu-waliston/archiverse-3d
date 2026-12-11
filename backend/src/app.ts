import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pino from 'pino';
import { pinoHttp } from 'pino-http';
import { config } from './config';
import { errorHandler } from './errors';
import { originGuard } from './middleware/auth';
import type { Repo } from './repo';
import { authRouter } from './routes/auth';
import { projectsRouter } from './routes/projects';

export function createApp(repo: Repo) {
  const origins = config.CORS_ORIGIN.split(',').map((s) => s.trim());
  const logger = pino({ level: config.LOG_LEVEL, redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'] });
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(pinoHttp({ logger, genReqId: (req, res) => { const id = (req.headers['x-request-id'] as string) ?? randomUUID(); res.setHeader('x-request-id', id); return id; } }));
  app.use(helmet());
  app.use(cors({ origin: origins, credentials: true }));
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // Liveness barato; readiness consulta o banco.
  app.get('/api/health', async (req, res) => {
    try { await repo.ping(); res.json({ ok: true, db: true }); }
    catch (err) { req.log.error({ err }, 'health: banco indisponível'); res.status(503).json({ ok: false, db: false }); }
  });
  app.use('/api', originGuard(origins));
  app.use('/api/auth', authRouter(repo));
  app.use('/api/projects', projectsRouter(repo));
  app.use((_req, res) => res.status(404).json({ error: 'Rota não encontrada' }));
  app.use(errorHandler);
  return app;
}
