import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock, authState } = vi.hoisted(() => ({
  prismaMock: {
    college: { findUnique: vi.fn(), update: vi.fn() },
    branch: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    academicYear: { findFirst: vi.fn() },
    academicCalendarEvent: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
  },
  authState: {
    role: 'ADMIN' as 'ADMIN' | 'HOD' | 'TEACHER',
    collegeId: '00000000-0000-4000-8000-000000000001',
    branchIds: [] as string[],
  },
}));

vi.mock('../db/prisma.js', () => ({ prisma: prismaMock }));
vi.mock('../middleware/authentication.js', () => ({
  authenticate: (request: express.Request, _response: express.Response, next: express.NextFunction) => {
    request.auth = {
      id: '00000000-0000-4000-8000-000000000010',
      email: 'admin@example.test',
      fullName: 'Test Admin',
      role: authState.role,
      collegeId: authState.collegeId,
      teacherId: null,
      branchIds: authState.branchIds,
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

import { collegeRouter } from './college.js';
import { errorHandler } from '../middleware/error-handler.js';

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1', collegeRouter);
  app.use(errorHandler);
  return app;
}

describe('college and branch management routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.role = 'ADMIN';
    authState.branchIds = [];
  });

  it('returns only the authenticated user college', async () => {
    prismaMock.college.findUnique.mockResolvedValue({ id: authState.collegeId, name: 'Example Polytechnic', code: 'EX' });
    const response = await request(createTestApp()).get('/api/v1/college');
    expect(response.status).toBe(200);
    expect(prismaMock.college.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: authState.collegeId },
    }));
  });

  it('prevents HOD users from changing college configuration', async () => {
    authState.role = 'HOD';
    const response = await request(createTestApp()).patch('/api/v1/college').send({ name: 'Changed College' });
    expect(response.status).toBe(403);
    expect(prismaMock.college.update).not.toHaveBeenCalled();
  });

  it('creates a branch under the authenticated college, not a client-supplied college', async () => {
    prismaMock.branch.create.mockResolvedValue({ id: 'branch-id', collegeId: authState.collegeId, name: 'Computer Engineering', code: 'CM' });
    const response = await request(createTestApp()).post('/api/v1/branches').send({
      collegeId: '00000000-0000-4000-8000-000000000099',
      name: ' Computer Engineering ',
      code: 'CM',
    });
    expect(response.status).toBe(201);
    expect(prismaMock.branch.create).toHaveBeenCalledWith(expect.objectContaining({
      data: { collegeId: authState.collegeId, name: 'Computer Engineering', code: 'CM' },
    }));
  });

  it('limits HOD branch listings to the authenticated branch scope', async () => {
    authState.role = 'HOD';
    authState.branchIds = ['branch-a'];
    prismaMock.branch.findMany.mockResolvedValue([]);
    const response = await request(createTestApp()).get('/api/v1/branches');
    expect(response.status).toBe(200);
    expect(prismaMock.branch.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { collegeId: authState.collegeId, id: { in: ['branch-a'] } },
    }));
  });

  it('returns 409 rather than deleting a branch with dependent records', async () => {
    prismaMock.branch.deleteMany.mockRejectedValue({ code: 'P2003' });
    const response = await request(createTestApp()).delete('/api/v1/branches/branch-a');
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('BRANCH_IN_USE');
  });

  it('rejects empty branch updates', async () => {
    const response = await request(createTestApp()).patch('/api/v1/branches/branch-a').send({});
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('updates college attendance threshold for Admin', async () => {
    prismaMock.college.update.mockResolvedValue({
      id: authState.collegeId,
      name: 'Polytechnic',
      code: 'POLY',
      attendanceThresholdPercent: 80,
    });
    const response = await request(createTestApp())
      .patch('/api/v1/college')
      .send({ attendanceThresholdPercent: 80 });
    expect(response.status).toBe(200);
    expect(prismaMock.college.update).toHaveBeenCalledWith(expect.objectContaining({
      data: { attendanceThresholdPercent: 80 },
    }));
  });

  it('lists and creates academic calendar events for Admin/HOD', async () => {
    authState.role = 'HOD';
    prismaMock.academicCalendarEvent.findMany.mockResolvedValue([]);
    const listResponse = await request(createTestApp()).get('/api/v1/academic-calendar');
    expect(listResponse.status).toBe(200);

    prismaMock.academicCalendarEvent.create.mockResolvedValue({
      id: 'event-1',
      collegeId: authState.collegeId,
      title: 'Midterm Exams',
      eventType: 'EXAM',
      startsOn: new Date('2026-09-10T00:00:00.000Z'),
      endsOn: new Date('2026-09-15T00:00:00.000Z'),
    });
    const createResponse = await request(createTestApp()).post('/api/v1/academic-calendar').send({
      title: 'Midterm Exams',
      eventType: 'EXAM',
      startsOn: '2026-09-10',
      endsOn: '2026-09-15',
    });
    expect(createResponse.status).toBe(201);
    expect(createResponse.body.event.title).toBe('Midterm Exams');
  });
});
