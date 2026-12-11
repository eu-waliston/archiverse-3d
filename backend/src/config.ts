import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');
const Env = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET deve ter ao menos 32 caracteres'),
  PORT: z.coerce.number().default(3001),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  NODE_ENV: z.string().default('development'),
  LOG_LEVEL: z.string().default('info'),
  ACCESS_TTL_SECONDS: z.coerce.number().default(15 * 60),
  REFRESH_TTL_DAYS: z.coerce.number().default(30),
  AUTH_RATE_LIMIT: z.coerce.number().default(50),
  COOKIE_SECURE: bool.optional(),
});
const env = Env.parse(process.env);
export const config = { ...env, COOKIE_SECURE: env.COOKIE_SECURE ?? env.NODE_ENV === 'production' };
