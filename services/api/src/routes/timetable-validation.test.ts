import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, service } = vi.hoisted(() => ({
  auth: { role: 'ADMIN' as 'ADMIN' | 'HOD' | 'TEACHER', collegeId: '00000000-0000-4000-8000-000000000001', branchIds: [] as string[], teacherId: null as string | null },
  service: { validateTimetable: vi.fn() },
}));

vi.mock('../middleware/authentication.js', () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.auth = { id: '00000000-0000-4000-8000-000000000010', email: 'test@example.test', fullName: 'Test', role: auth.role, collegeId: auth.collegeId, teacherId: auth.teacherId, branchIds: auth.branchIds };
    next();
  },
}));
vi.mock('../timetable-validation/service.js', () => service);
import { timetableValidationRouter } from './timetable-validation.js';
import { errorHandler } from '../middleware/error-handler.js';

const app = () => { const a = express(); a.use(express.json()); a.use('/api/v1', timetableValidationRouter); a.use(errorHandler); return a; };

describe('timetable validation route', () => {
  beforeEach(() => { vi.clearAllMocks(); auth.role = 'ADMIN'; });
  it('returns validation results for an accessible timetable', async () => {
    service.validateTimetable.mockResolvedValue({ kind: 'OK', validation: { valid: false, issueCount: 1, issues: [{ code: 'WEEKLY_REQUIREMENT_MISSING' }] } });
    const response = await request(app()).get('/api/v1/timetables/version-id/validation');
    expect(response.status).toBe(200);
    expect(response.body.validation.valid).toBe(false);
    expect(service.validateTimetable).toHaveBeenCalledWith(expect.objectContaining({ collegeId: auth.collegeId, role: 'ADMIN' }), 'version-id');
  });
  it('returns 404 when the timetable is outside the caller scope', async () => {
    service.validateTimetable.mockResolvedValue({ kind: 'NOT_FOUND' });
    const response = await request(app()).get('/api/v1/timetables/foreign-version/validation');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('TIMETABLE_NOT_FOUND');
  });
  it('allows teachers to inspect timetable validation without granting edit access', async () => {
    auth.role = 'TEACHER';
    service.validateTimetable.mockResolvedValue({ kind: 'OK', validation: { valid: true, issueCount: 0, issues: [] } });
    const response = await request(app()).get('/api/v1/timetables/version-id/validation');
    expect(response.status).toBe(200);
  });
});
