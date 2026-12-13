import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const { auth, service } = vi.hoisted(() => ({
  auth: { role: 'ADMIN' as 'ADMIN' | 'HOD' | 'TEACHER' },
  service: { transitionTimetable: vi.fn() },
}));
vi.mock('../middleware/authentication.js', () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.auth = { id: '00000000-0000-4000-8000-000000000010', email: 'test@example.test', fullName: 'Test', role: auth.role, collegeId: '00000000-0000-4000-8000-000000000001', teacherId: null, branchIds: [] }; next();
  },
  requireRoles: (...roles: Array<'ADMIN' | 'HOD' | 'TEACHER'>) => (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!req.auth || !roles.includes(req.auth.role)) { res.status(403).json({ error: { code: 'FORBIDDEN' } }); return; } next();
  },
}));
vi.mock('../timetable-lifecycle/service.js', () => service);
import { timetableLifecycleRouter } from './timetable-lifecycle.js';
import { errorHandler } from '../middleware/error-handler.js';
const app = () => { const a = express(); a.use(express.json()); a.use('/api/v1', timetableLifecycleRouter); a.use(errorHandler); return a; };
describe('timetable lifecycle route', () => {
  beforeEach(() => { vi.clearAllMocks(); auth.role = 'ADMIN'; });
  it('transitions using authenticated scope', async () => {
    service.transitionTimetable.mockResolvedValue({ kind: 'OK', timetable: { id: 't1', status: 'PUBLISHED' } });
    const response = await request(app()).post('/api/v1/timetables/t1/transitions').send({ action: 'PUBLISH' });
    expect(response.status).toBe(200);
    expect(service.transitionTimetable).toHaveBeenCalledWith(expect.objectContaining({ userId: '00000000-0000-4000-8000-000000000010' }), 't1', 'PUBLISH');
  });
  it('rejects teachers', async () => {
    auth.role = 'TEACHER';
    const response = await request(app()).post('/api/v1/timetables/t1/transitions').send({ action: 'PUBLISH' });
    expect(response.status).toBe(403);
    expect(service.transitionTimetable).not.toHaveBeenCalled();
  });
  it('validates the requested action', async () => {
    const response = await request(app()).post('/api/v1/timetables/t1/transitions').send({ action: 'DELETE' });
    expect(response.status).toBe(400);
    expect(service.transitionTimetable).not.toHaveBeenCalled();
  });
  it('returns conflict for invalid transitions', async () => {
    service.transitionTimetable.mockResolvedValue({ kind: 'INVALID_TRANSITION', currentStatus: 'PUBLISHED', expectedStatus: 'GENERATED' });
    const response = await request(app()).post('/api/v1/timetables/t1/transitions').send({ action: 'PUBLISH' });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('INVALID_TIMETABLE_TRANSITION');
  });
});
