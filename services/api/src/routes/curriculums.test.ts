import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  role: 'ADMIN' as 'ADMIN' | 'HOD' | 'TEACHER',
  collegeId: '00000000-0000-4000-8000-000000000001',
  branchIds: [] as string[],
  db: {
    curriculum: { findMany: vi.fn(), create: vi.fn() },
    branch: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock('../db/prisma.js', () => ({ prisma: state.db }));
vi.mock('../middleware/authentication.js', () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.auth = {
      id: '00000000-0000-4000-8000-000000000010', email: 'admin@example.test',
      fullName: 'Test User', role: state.role, collegeId: state.collegeId,
      teacherId: null, branchIds: state.branchIds,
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
import { curriculumRouter } from './curriculums.js';
import { errorHandler } from '../middleware/error-handler.js';

const app = () => {
  const instance = express();
  instance.use(express.json());
  instance.use('/api/v1', curriculumRouter);
  instance.use(errorHandler);
  return instance;
};
const branchA = '00000000-0000-4000-8000-000000000020';

describe('curriculum routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.role = 'ADMIN';
    state.branchIds = [];
  });

  it('lists curricula within the authenticated college and branch scope', async () => {
    state.role = 'TEACHER';
    state.branchIds = [branchA];
    state.db.curriculum.findMany.mockResolvedValue([]);
    const response = await request(app()).get('/api/v1/curriculums');
    expect(response.status).toBe(200);
    expect(state.db.curriculum.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { collegeId: state.collegeId, branches: { some: { branchId: { in: [branchA] } } } },
    }));
  });

  it('creates a curriculum with explicit admission batches and branches', async () => {
    const curriculum = { id: 'curriculum-id', code: 'C-23', batches: [{ admissionYear: 2023 }, { admissionYear: 2024 }, { admissionYear: 2025 }] };
    state.db.branch.findMany.mockResolvedValue([{ id: branchA }]);
    state.db.$transaction.mockImplementation(async (callback: (tx: unknown) => unknown) =>
      callback({ curriculum: { create: vi.fn().mockResolvedValue(curriculum) } }));
    const response = await request(app()).post('/api/v1/curriculums').send({
      code: 'C-23', name: 'Curriculum 2023', admissionBatches: [2023, 2024, 2025], branchIds: [branchA],
    });
    expect(response.status).toBe(201);
    expect(response.body.curriculum.code).toBe('C-23');
  });

  it('prevents teachers from creating curriculum versions', async () => {
    state.role = 'TEACHER';
    const response = await request(app()).post('/api/v1/curriculums').send({
      code: 'C-26', name: 'Curriculum 2026', admissionBatches: [2026, 2027, 2028], branchIds: [branchA],
    });
    expect(response.status).toBe(403);
    expect(state.db.branch.findMany).not.toHaveBeenCalled();
  });

  it('rejects duplicate admission years in a curriculum request', async () => {
    const response = await request(app()).post('/api/v1/curriculums').send({
      code: 'C-23', name: 'Curriculum 2023', admissionBatches: [2023, 2023], branchIds: [branchA],
    });
    expect(response.status).toBe(400);
    expect(state.db.branch.findMany).not.toHaveBeenCalled();
  });

  it('rejects branches outside the authenticated college', async () => {
    state.db.branch.findMany.mockResolvedValue([]);
    const response = await request(app()).post('/api/v1/curriculums').send({
      code: 'C-23', name: 'Curriculum 2023', admissionBatches: [2023], branchIds: [branchA],
    });
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('BRANCH_NOT_FOUND');
  });
});
