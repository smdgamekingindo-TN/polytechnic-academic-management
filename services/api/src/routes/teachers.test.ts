import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock, authState } = vi.hoisted(() => ({
  prismaMock: { teacher: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() } },
  authState: {
    role: 'ADMIN' as 'ADMIN' | 'HOD' | 'TEACHER',
    collegeId: '00000000-0000-4000-8000-000000000001',
    branchIds: [] as string[],
    teacherId: null as string | null,
  },
}));

vi.mock('../db/prisma.js', () => ({ prisma: prismaMock }));
vi.mock('../middleware/authentication.js', () => ({
  authenticate: (request: express.Request, _response: express.Response, next: express.NextFunction) => {
    request.auth = {
      id: '00000000-0000-4000-8000-000000000010',
      email: 'user@example.test', fullName: 'Test User', role: authState.role,
      collegeId: authState.collegeId, teacherId: authState.teacherId, branchIds: authState.branchIds,
    };
    next();
  },
  requireRoles: (...roles: Array<'ADMIN' | 'HOD' | 'TEACHER'>) =>
    (request: express.Request, response: express.Response, next: express.NextFunction) => {
      if (!request.auth || !roles.includes(request.auth.role)) {
        response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Forbidden.' } });
        return;
      }
      next();
    },
}));

import { teacherRouter } from './teachers.js';
import { errorHandler } from '../middleware/error-handler.js';

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1', teacherRouter);
  app.use(errorHandler);
  return app;
}

describe('teacher routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.role = 'ADMIN';
    authState.branchIds = [];
    authState.teacherId = null;
  });

  it('lists teachers only for the authenticated college', async () => {
    prismaMock.teacher.findMany.mockResolvedValue([]);
    const response = await request(createTestApp()).get('/api/v1/teachers');
    expect(response.status).toBe(200);
    expect(prismaMock.teacher.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { collegeId: authState.collegeId },
    }));
  });

  it('limits HOD teacher listings to profiles with assignments in authorized branches', async () => {
    authState.role = 'HOD';
    authState.branchIds = ['branch-a'];
    prismaMock.teacher.findMany.mockResolvedValue([]);
    const response = await request(createTestApp()).get('/api/v1/teachers');
    expect(response.status).toBe(200);
    expect(prismaMock.teacher.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { collegeId: authState.collegeId, assignments: { some: { section: { branchId: { in: ['branch-a'] } } } } },
    }));
  });

  it('limits teacher accounts to their own profile', async () => {
    authState.role = 'TEACHER';
    authState.teacherId = '00000000-0000-4000-8000-000000000020';
    prismaMock.teacher.findMany.mockResolvedValue([]);
    const response = await request(createTestApp()).get('/api/v1/teachers');
    expect(response.status).toBe(200);
    expect(prismaMock.teacher.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { collegeId: authState.collegeId, id: authState.teacherId },
    }));
  });

  it('creates a teacher under the authenticated college', async () => {
    prismaMock.teacher.create.mockResolvedValue({ id: 'teacher-id', collegeId: authState.collegeId });
    const response = await request(createTestApp()).post('/api/v1/teachers').send({
      collegeId: '00000000-0000-4000-8000-000000000099', teacherCode: 'T-001', fullName: 'Test Teacher',
    });
    expect(response.status).toBe(201);
    expect(prismaMock.teacher.create).toHaveBeenCalledWith(expect.objectContaining({
      data: { collegeId: authState.collegeId, teacherCode: 'T-001', fullName: 'Test Teacher' },
    }));
  });

  it('prevents HOD users from creating teacher profiles', async () => {
    authState.role = 'HOD';
    const response = await request(createTestApp()).post('/api/v1/teachers').send({
      teacherCode: 'T-001', fullName: 'Test Teacher',
    });
    expect(response.status).toBe(403);
    expect(prismaMock.teacher.create).not.toHaveBeenCalled();
  });

  it('rejects empty profile updates', async () => {
    const response = await request(createTestApp()).patch('/api/v1/teachers/teacher-id').send({});
    expect(response.status).toBe(400);
    expect(prismaMock.teacher.updateMany).not.toHaveBeenCalled();
  });

  it('returns conflict when deleting a teacher with dependent records', async () => {
    prismaMock.teacher.deleteMany.mockRejectedValue({ code: 'P2003' });
    const response = await request(createTestApp()).delete('/api/v1/teachers/teacher-id');
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('TEACHER_IN_USE');
  });
});
