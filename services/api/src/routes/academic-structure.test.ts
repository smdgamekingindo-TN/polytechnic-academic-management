import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock, authState } = vi.hoisted(() => ({
  prismaMock: {
    academicYear: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    semester: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    section: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    branch: { findFirst: vi.fn() },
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

import { academicStructureRouter } from './academic-structure.js';
import { errorHandler } from '../middleware/error-handler.js';

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1', academicStructureRouter);
  app.use(errorHandler);
  return app;
}

describe('academic structure routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.role = 'ADMIN';
    authState.branchIds = [];
  });

  it('lists academic years only for the authenticated college', async () => {
    prismaMock.academicYear.findMany.mockResolvedValue([]);
    const response = await request(createTestApp()).get('/api/v1/academic-years');
    expect(response.status).toBe(200);
    expect(prismaMock.academicYear.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { collegeId: authState.collegeId },
    }));
  });

  it('creates an academic year under the authenticated college', async () => {
    prismaMock.academicYear.create.mockResolvedValue({ id: 'year-id', collegeId: authState.collegeId });
    const response = await request(createTestApp()).post('/api/v1/academic-years').send({
      collegeId: '00000000-0000-4000-8000-000000000099',
      name: '2026-27', startsOn: '2026-06-01', endsOn: '2027-04-30',
    });
    expect(response.status).toBe(201);
    expect(prismaMock.academicYear.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ collegeId: authState.collegeId, name: '2026-27' }),
    }));
  });

  it('rejects invalid academic year date ranges', async () => {
    const response = await request(createTestApp()).post('/api/v1/academic-years').send({
      name: '2026-27', startsOn: '2027-06-01', endsOn: '2026-04-30',
    });
    expect(response.status).toBe(400);
    expect(prismaMock.academicYear.create).not.toHaveBeenCalled();
  });

  it('prevents HOD users from creating academic years', async () => {
    authState.role = 'HOD';
    const response = await request(createTestApp()).post('/api/v1/academic-years').send({
      name: '2026-27', startsOn: '2026-06-01', endsOn: '2027-04-30',
    });
    expect(response.status).toBe(403);
    expect(prismaMock.academicYear.create).not.toHaveBeenCalled();
  });

  it('does not create a section when its branch or semester is outside the college', async () => {
    prismaMock.branch.findFirst.mockResolvedValue({ id: 'branch-id' });
    prismaMock.semester.findFirst.mockResolvedValue(null);
    const response = await request(createTestApp()).post('/api/v1/branches/branch-id/sections').send({
      semesterId: '00000000-0000-4000-8000-000000000002', yearOfStudy: 1, name: 'A',
    });
    expect(response.status).toBe(404);
    expect(prismaMock.section.create).not.toHaveBeenCalled();
  });

  it('limits section listings to the authenticated branch scope', async () => {
    authState.role = 'HOD';
    authState.branchIds = ['branch-a'];
    prismaMock.section.findMany.mockResolvedValue([]);
    const response = await request(createTestApp()).get('/api/v1/branches/branch-a/sections');
    expect(response.status).toBe(200);
    expect(prismaMock.section.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ branchId: { in: ['branch-a'] }, branch: { collegeId: authState.collegeId } }),
    }));
  });

  it('rejects empty section updates', async () => {
    const response = await request(createTestApp()).patch('/api/v1/sections/section-id').send({});
    expect(response.status).toBe(400);
    expect(prismaMock.section.updateMany).not.toHaveBeenCalled();
  });

  it('returns a conflict when a semester with dependent sections cannot be deleted', async () => {
    prismaMock.semester.deleteMany.mockRejectedValue({ code: 'P2003' });
    const response = await request(createTestApp()).delete('/api/v1/semesters/semester-id');
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SEMESTER_IN_USE');
  });
});
