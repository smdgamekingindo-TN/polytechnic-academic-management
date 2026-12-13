import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { login, refreshSession, revokeSession } from '../auth/service.js';
import { authenticate } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';

const router = Router();
const credentialsSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
});
const refreshSchema = z.object({ refreshToken: z.string().min(40).max(128) });

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many login attempts. Try again later.' } },
});

router.post('/login', loginLimiter, validateBody(credentialsSchema), async (request, response) => {
  const result = await login(request.body.email as string, request.body.password as string);
  if (!result) {
    response.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } });
    return;
  }
  response.status(200).json(result);
});

router.post('/refresh', validateBody(refreshSchema), async (request, response) => {
  const result = await refreshSession(request.body.refreshToken as string);
  if (!result) {
    response.status(401).json({ error: { code: 'INVALID_REFRESH_TOKEN', message: 'The refresh token is invalid, expired or already used.' } });
    return;
  }
  response.status(200).json(result);
});

router.post('/logout', validateBody(refreshSchema), async (request, response) => {
  await revokeSession(request.body.refreshToken as string);
  response.status(204).end();
});

router.get('/me', authenticate, (request, response) => {
  response.status(200).json({ user: request.auth });
});

export { router as authRouter };
