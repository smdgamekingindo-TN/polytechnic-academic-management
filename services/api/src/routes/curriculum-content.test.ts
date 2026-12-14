import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  role: 'ADMIN' as 'ADMIN' | 'HOD' | 'TEACHER',
  prisma: {
    curriculum: { findFirst: vi.fn() },
    curriculumSubject: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    curriculumUnit: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    curriculumTopic: { create: vi.fn() },
  },
}));

vi.mock('../db/prisma.js', () => ({ prisma: state.prisma }));
vi.mock('../middleware/authentication.js', () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.auth = {
      id: '00000000-0000-4000-8000-000000000010',
      email: 'admin@example.test',
      fullName: 'Admin',
      role: state.role,
      collegeId: '00000000-0000-4000-8000-000000000001',
      teacherId: null,
      branchIds: ['00000000-0000-4000-8000-000000000002'],
    };
    next();
  },
  requireRoles: (...roles: Array<'ADMIN' | 'HOD' | 'TEACHER'>) =>
    (req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (!req.auth || !roles.includes(req.auth.role)) {
        res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Forbidden.' } });
        return;
      }
      next();
    },
}));

import { curriculumContentRouter } from './curriculum-content.js';
import { errorHandler } from '../middleware/error-handler.js';

const app = () => {
  const a = express();
  a.use(express.json());
  a.use('/api/v1', curriculumContentRouter);
  a.use(errorHandler);
  return a;
};

const uuid = '00000000-0000-4000-8000-000000000002';

describe('curriculum content routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.role = 'ADMIN';
  });

  it('lists curriculum subjects within branch scope', async () => {
    state.prisma.curriculum.findFirst.mockResolvedValue({
      id: uuid,
      branches: [{ branchId: uuid }],
    });
    state.prisma.curriculumSubject.findMany.mockResolvedValue([{ id: 's1', code: 'CS101' }]);

    const res = await request(app()).get(`/api/v1/curriculums/${uuid}/subjects`);
    expect(res.status).toBe(200);
    expect(res.body.subjects).toHaveLength(1);
  });

  it('creates units and topics for Admin/HOD and denies Teacher', async () => {
    state.role = 'TEACHER';
    const denied = await request(app())
      .post(`/api/v1/curriculum-subjects/${uuid}/units`)
      .send({ number: 1, title: 'Introduction' });
    expect(denied.status).toBe(403);

    state.role = 'HOD';
    state.prisma.curriculumSubject.findFirst.mockResolvedValue({ id: uuid });
    state.prisma.curriculumUnit.create.mockResolvedValue({ id: 'u1', number: 1, title: 'Introduction' });
    const unitRes = await request(app())
      .post(`/api/v1/curriculum-subjects/${uuid}/units`)
      .send({ number: 1, title: 'Introduction' });
    expect(unitRes.status).toBe(201);

    state.prisma.curriculumUnit.findFirst.mockResolvedValue({ id: 'u1' });
    state.prisma.curriculumTopic.create.mockResolvedValue({ id: 't1', number: 1, title: 'Basics' });
    const topicRes = await request(app())
      .post('/api/v1/curriculum-units/u1/topics')
      .send({ number: 1, title: 'Basics' });
    expect(topicRes.status).toBe(201);
  });
});
