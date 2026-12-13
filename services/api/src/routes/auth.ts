import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { login, provisionUser, refreshSession, revokeSession } from '../auth/service.js';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';

const router = Router();
const credentialsSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
});
const refreshSchema = z.object({ refreshToken: z.string().min(40).max(128) });
const provisionUserSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  fullName: z.string().trim().min(2).max(120),
  password: z.string().min(12).max(128),
  role: z.enum(['HOD', 'TEACHER']),
  teacherId: z.string().uuid().optional(),
  branchIds: z.array(z.string().uuid()).max(100).optional(),
});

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

router.post('/users', authenticate, requireRoles('ADMIN'), validateBody(provisionUserSchema), async (request, response) => {\n  try {\n    const user = await provisionUser({ ...request.body, collegeId: request.auth!.collegeId });\n    response.status(201).json({ user });\n  } catch (error) {\n    const code = error instanceof Error ? error.message : '';\n    if (code === 'HOD_BRANCH_SCOPE_REQUIRED' || code === 'TEACHER_PROFILE_REQUIRED' || code === 'INVALID_BRANCH_SCOPE' || code === 'INVALID_TEACHER_PROFILE') {\n      response.status(400).json({ error: { code, message: 'The supplied role scope or teacher profile is invalid.' } });\n      return;\n    }\n    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {\n      response.status(409).json({ error: { code: 'EMAIL_ALREADY_EXISTS', message: 'An account with this email already exists.' } });\n      return;\n    }\n    throw error;\n  }\n});\n\nrouter.get('/me', authenticate, (request, response) => {
  response.status(200).json({ user: request.auth });
});

export { router as authRouter };
