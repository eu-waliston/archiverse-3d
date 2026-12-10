import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db';
import { ah, HttpError } from '../errors';
import { AuthedRequest, requireAuth, signToken } from '../middleware/auth';

const Register = z.object({ name: z.string().trim().min(1).max(80), email: z.string().trim().toLowerCase().email(), password: z.string().min(8).max(128) });
const Login = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(128) });
const publicUser = (u: { id: string; email: string; name: string }) => ({ id: u.id, email: u.email, name: u.name });

export const authRouter = Router();
authRouter.use(rateLimit({ windowMs: 15 * 60_000, limit: 50, standardHeaders: true, legacyHeaders: false }));

authRouter.post('/register', ah(async (req, res) => {
  const { name, email, password } = Register.parse(req.body);
  if (await prisma.user.findUnique({ where: { email } })) throw new HttpError(409, 'E-mail já cadastrado');
  const user = await prisma.user.create({ data: { name, email, passwordHash: await bcrypt.hash(password, 12) } });
  res.status(201).json({ token: signToken(user.id), user: publicUser(user) });
}));

authRouter.post('/login', ah(async (req, res) => {
  const { email, password } = Login.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email } });
  // Mesma resposta para e-mail inexistente e senha errada (evita enumeração de contas).
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(401, 'Credenciais inválidas');
  res.json({ token: signToken(user.id), user: publicUser(user) });
}));

authRouter.get('/me', requireAuth, ah(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: (req as AuthedRequest).userId } });
  if (!user) throw new HttpError(401, 'Usuário não encontrado');
  res.json({ user: publicUser(user) });
}));
