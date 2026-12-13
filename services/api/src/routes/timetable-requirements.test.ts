import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, service } = vi.hoisted(() => ({
  auth: { role: 'ADMIN' as 'ADMIN' | 'HOD' | 'TEACHER', collegeId: '00000000-0000-4000-8000-000000000001', branchIds: [] as string[], teacherId: null as string | null },
  service: { getRequirement: vi.fn(), saveRequirement: vi.fn(), deleteRequirement: vi.fn() },
}));
vi.mock('../middleware/authentication.js', () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.auth = { id: '00000000-0000-4000-8000-000000000010', email: 'test@example.test', fullName: 'Test', role: auth.role, collegeId: auth.collegeId, teacherId: auth.teacherId, branchIds: auth.branchIds };
    next();
  },
  requireRoles: (...roles: Array<'ADMIN' | 'HOD' | 'TEACHER'>) => (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!req.auth || !roles.includes(req.auth.role)) { res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Forbidden.' } }); return; }
    next();
  },
}));
vi.mock('../timetable-requirements/service.js', () => service);
import { timetableRequirementRouter } from './timetable-requirements.js';
import { errorHandler } from '../middleware/error-handler.js';
const app = () => { const a = express(); a.use(express.json()); a.use('/api/v1', timetableRequirementRouter); a.use(errorHandler); return a; };

describe('timetable requirement routes', () => {
  beforeEach(() => { vi.clearAllMocks(); auth.role = 'ADMIN'; auth.branchIds = []; auth.teacherId = null; });
  it('returns the requirement for an accessible assignment', async () => {
    service.getRequirement.mockResolvedValue({ kind: 'OK', requirement: null });
    const response = await request(app()).get('/api/v1/teaching-assignments/assignment-a/timetable-requirement');
    expect(response.status).toBe(200);
    expect(service.getRequirement).toHaveBeenCalledWith(expect.objectContaining({ collegeId: auth.collegeId, role: 'ADMIN' }), 'assignment-a');
  });
  it('saves weekly theory and practical requirements', async () => {
    service.saveRequirement.mockResolvedValue({ kind: 'OK', requirement: { theoryPeriodsPerWeek: 4, practicalPeriodsPerWeek: 3, practicalSessionLength: 3 } });
    const response = await request(app()).put('/api/v1/teaching-assignments/assignment-a/timetable-requirement').send({ theoryPeriodsPerWeek: 4, practicalPeriodsPerWeek: 3, practicalSessionLength: 3 });
    expect(response.status).toBe(200);
    expect(service.saveRequirement).toHaveBeenCalledWith(expect.objectContaining({ assignmentId: 'assignment-a', theoryPeriodsPerWeek: 4, practicalPeriodsPerWeek: 3 }));
  });
  it('rejects negative period counts', async () => {
    const response = await request(app()).put('/api/v1/teaching-assignments/assignment-a/timetable-requirement').send({ theoryPeriodsPerWeek: -1, practicalPeriodsPerWeek: 0, practicalSessionLength: 1 });
    expect(response.status).toBe(400);
    expect(service.saveRequirement).not.toHaveBeenCalled();
  });
  it('rejects a required lab outside the assignment branch or college', async () => {
    service.saveRequirement.mockResolvedValue({ kind: 'LAB_NOT_FOUND' });
    const response = await request(app()).put('/api/v1/teaching-assignments/assignment-a/timetable-requirement').send({ theoryPeriodsPerWeek: 2, practicalPeriodsPerWeek: 3, practicalSessionLength: 3, requiredLabId: '00000000-0000-4000-8000-000000000020' });
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('REQUIRED_LAB_NOT_FOUND');
  });
  it('does not allow teachers to delete requirements', async () => {
    auth.role = 'TEACHER';
    const response = await request(app()).delete('/api/v1/teaching-assignments/assignment-a/timetable-requirement');
    expect(response.status).toBe(403);
    expect(service.deleteRequirement).not.toHaveBeenCalled();
  });
  it('returns not found outside the user assignment scope', async () => {
    service.getRequirement.mockResolvedValue({ kind: 'NOT_FOUND' });
    const response = await request(app()).get('/api/v1/teaching-assignments/assignment-a/timetable-requirement');
    expect(response.status).toBe(404);
  });
});
