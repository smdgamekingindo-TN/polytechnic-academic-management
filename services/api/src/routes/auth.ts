import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { listUsers, login, provisionUser, refreshSession, revokeSession, updateUser } from '../auth/service.js';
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
const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  isActive: z.boolean().optional(),
  branchIds: z.array(z.string().uuid()).max(100).optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field must be provided.');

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

router.get('/users', authenticate, requireRoles('ADMIN'), async (request, response) => {
  const users = await listUsers(request.auth!.collegeId);
  response.status(200).json({ users });
});

router.post('/users', authenticate, requireRoles('ADMIN'), validateBody(provisionUserSchema), async (request, response) => {
  try {
    const user = await provisionUser({ ...request.body, collegeId: request.auth!.collegeId });
    response.status(201).json({ user });
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'HOD_BRANCH_SCOPE_REQUIRED' || code === 'TEACHER_PROFILE_REQUIRED' || code === 'INVALID_BRANCH_SCOPE' || code === 'INVALID_TEACHER_PROFILE') {
      response.status(400).json({ error: { code, message: 'The supplied role scope or teacher profile is invalid.' } });
      return;
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      response.status(409).json({ error: { code: 'EMAIL_ALREADY_EXISTS', message: 'An account with this email already exists.' } });
      return;
    }
    throw error;
  }
});

router.patch('/users/:userId', authenticate, requireRoles('ADMIN'), validateBody(updateUserSchema), async (request, response) => {
  try {
    const user = await updateUser({
      ...request.body,
      collegeId: request.auth!.collegeId,
      userId: request.params.userId!,
      actorId: request.auth!.id,
    });
    if (!user) {
      response.status(404).json({ error: { code: 'USER_NOT_FOUND', message: 'The user was not found in this college.' } });
      return;
    }
    response.status(200).json({ user });
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'CANNOT_DEACTIVATE_SELF') {
      response.status(400).json({ error: { code, message: 'You cannot deactivate your own active admin account.' } });
      return;
    }
    if (code === 'HOD_BRANCH_SCOPE_REQUIRED' || code === 'INVALID_BRANCH_SCOPE') {
      response.status(400).json({ error: { code, message: 'The supplied branch scope is invalid.' } });
      return;
    }
    throw error;
  }
});

router.get('/me', authenticate, (request, response) => {
  response.status(200).json({ user: request.auth });
});

export { router as authRouter };
