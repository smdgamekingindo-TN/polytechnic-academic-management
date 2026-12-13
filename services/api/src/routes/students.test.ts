import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock, authState } = vi.hoisted(() => ({
  prismaMock: {
    student: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    section: { findFirst: vi.fn() },
    $transaction: vi.fn(),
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
      id: '00000000-0000-4000-8000-000000000010', email: 'admin@example.test', fullName: 'Test Admin',
      role: authState.role, collegeId: authState.collegeId,
      teacherId: authState.role === 'TEACHER' ? '00000000-0000-4000-8000-000000000010' : null,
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

import { studentRouter } from './students.js';
import { errorHandler } from '../middleware/error-handler.js';

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1', studentRouter);
  app.use(errorHandler);
  return app;
}

describe('student management routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.role = 'ADMIN';
    authState.branchIds = [];
  });

  it('lists students only within the authenticated college', async () => {
    prismaMock.student.findMany.mockResolvedValue([]);
    const response = await request(createTestApp()).get('/api/v1/students');
    expect(response.status).toBe(200);
    expect(prismaMock.student.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ collegeId: authState.collegeId }),
    }));
  });

  it('rejects a HOD listing outside the assigned branch scope', async () => {
    authState.role = 'HOD';
    authState.branchIds = ['branch-a'];
    const response = await request(createTestApp()).get('/api/v1/students?branchId=branch-b');
    expect(response.status).toBe(403);
    expect(prismaMock.student.findMany).not.toHaveBeenCalled();
  });

  it('limits teacher student listings to classes assigned to the authenticated teacher', async () => {
    authState.role = 'TEACHER';
    prismaMock.student.findMany.mockResolvedValue([]);
    const response = await request(createTestApp()).get('/api/v1/students');
    expect(response.status).toBe(200);
    expect(prismaMock.student.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        enrollments: expect.objectContaining({
          some: expect.objectContaining({
            section: expect.objectContaining({
              teachingAssignments: { some: { teacherId: '00000000-0000-4000-8000-000000000010' } },
            }),
          }),
        }),
      }),
    }));
  });

  it('prevents teachers from creating student records', async () => {
    authState.role = 'TEACHER';
    const response = await request(createTestApp()).post('/api/v1/students').send({
      pin: '26001', fullName: 'Test Student', academicYearId: '00000000-0000-4000-8000-000000000002',
      sectionId: '00000000-0000-4000-8000-000000000003',
    });
    expect(response.status).toBe(403);
    expect(prismaMock.section.findFirst).not.toHaveBeenCalled();
  });

  it('rejects invalid student input', async () => {
    const response = await request(createTestApp()).post('/api/v1/students').send({
      pin: '', fullName: 'A', academicYearId: 'bad', sectionId: 'bad',
    });
    expect(response.status).toBe(400);
    expect(prismaMock.section.findFirst).not.toHaveBeenCalled();
  });

  it('requires the section semester to belong to the selected academic year', async () => {
    prismaMock.section.findFirst.mockResolvedValue(null);
    const response = await request(createTestApp()).post('/api/v1/students').send({
      pin: '26001', fullName: 'Test Student', academicYearId: '00000000-0000-4000-8000-000000000002',
      sectionId: '00000000-0000-4000-8000-000000000003',
    });
    expect(response.status).toBe(404);
    expect(prismaMock.section.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ semester: { academicYearId: '00000000-0000-4000-8000-000000000002' } }),
    }));
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('creates a student and enrollment in one transaction', async () => {
    authState.role = 'HOD';
    authState.branchIds = ['branch-a'];
    prismaMock.section.findFirst.mockResolvedValue({ id: 'section-id' });
    const transaction = {
      student: {
        create: vi.fn().mockResolvedValue({ id: 'student-id' }),
        findFirst: vi.fn().mockResolvedValue({ id: 'student-id', pin: '26001', fullName: 'Test Student' }),
      },
      enrollment: { create: vi.fn().mockResolvedValue({ id: 'enrollment-id' }) },
    };
    prismaMock.$transaction.mockImplementation(async (callback: (tx: typeof transaction) => Promise<unknown>) => callback(transaction));
    const response = await request(createTestApp()).post('/api/v1/students').send({
      pin: '26001', fullName: 'Test Student', academicYearId: '00000000-0000-4000-8000-000000000002',
      sectionId: '00000000-0000-4000-8000-000000000003',
    });
    expect(response.status).toBe(201);
    expect(transaction.student.create).toHaveBeenCalled();
    expect(transaction.enrollment.create).toHaveBeenCalledWith({ data: {
      studentId: 'student-id', sectionId: '00000000-0000-4000-8000-000000000003',
      academicYearId: '00000000-0000-4000-8000-000000000002',
    } });
  });

  it('rejects empty student updates', async () => {
    const response = await request(createTestApp()).patch('/api/v1/students/student-id').send({});
    expect(response.status).toBe(400);
    expect(prismaMock.student.updateMany).not.toHaveBeenCalled();
  });
});
