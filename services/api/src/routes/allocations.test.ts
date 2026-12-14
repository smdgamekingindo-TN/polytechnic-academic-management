import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  role: 'HOD' as 'ADMIN' | 'HOD' | 'TEACHER',
  service: {
    listPracticalBatches: vi.fn(),
    createPracticalBatch: vi.fn(),
    deletePracticalBatch: vi.fn(),
    listExamSessions: vi.fn(),
    createExamSession: vi.fn(),
    deleteExamSession: vi.fn(),
    allocateExamRoom: vi.fn(),
    getExamSeatingExport: vi.fn(),
  },
}));

vi.mock('../middleware/authentication.js', () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.auth = {
      id: '00000000-0000-4000-8000-000000000010',
      email: 'hod@example.test',
      fullName: 'HOD User',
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
vi.mock('../allocations/service.js', () => state.service);

import { allocationsRouter } from './allocations.js';
import { errorHandler } from '../middleware/error-handler.js';

const app = () => {
  const a = express();
  a.use(express.json());
  a.use('/api/v1', allocationsRouter);
  a.use(errorHandler);
  return a;
};

const uuid = '00000000-0000-4000-8000-000000000099';

describe('allocations routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.role = 'HOD';
  });

  it('validates room capacity and equipment on practical batch creation', async () => {
    state.service.createPracticalBatch.mockResolvedValue({ kind: 'CAPACITY_EXCEEDED', capacity: 20 });
    const res = await request(app()).post('/api/v1/practical-batches').send({
      sectionId: uuid,
      subjectId: uuid,
      teacherId: uuid,
      roomId: uuid,
      name: 'Batch A',
      studentIds: [uuid],
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ROOM_CAPACITY_EXCEEDED');
  });

  it('prevents duplicate student seating across rooms and exports CSV', async () => {
    state.service.allocateExamRoom.mockResolvedValue({ kind: 'STUDENT_ALREADY_ALLOCATED', studentIds: [uuid] });
    const conflict = await request(app()).post(`/api/v1/exam-sessions/${uuid}/rooms`).send({
      roomId: uuid,
      studentIds: [uuid],
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('STUDENT_SEATING_CONFLICT');

    state.service.getExamSeatingExport.mockResolvedValue({
      session: { id: uuid },
      rows: [{ roomCode: 'R101', roomName: 'Hall 1', pin: '26CS001', fullName: 'Asha' }],
    });
    const csvRes = await request(app()).get(`/api/v1/exam-sessions/${uuid}/export`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('R101,Hall 1,26CS001,Asha');
  });
});
