import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, service } = vi.hoisted(() => ({
  auth: { role: 'ADMIN' as 'ADMIN' | 'HOD' | 'TEACHER', collegeId: '00000000-0000-4000-8000-000000000001', branchIds: [] as string[], teacherId: null as string | null },
  service: { generateTimetable: vi.fn() },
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
vi.mock('../timetable-generator/service.js', () => service);
import { timetableGenerationRouter } from './timetable-generation.js';
import { errorHandler } from '../middleware/error-handler.js';

const app = () => { const a = express(); a.use(express.json()); a.use('/api/v1', timetableGenerationRouter); a.use(errorHandler); return a; };

describe('timetable generation route', () => {
  beforeEach(() => { vi.clearAllMocks(); auth.role = 'ADMIN'; auth.branchIds = []; auth.teacherId = null; });

  it('generates an accessible draft and returns validation details', async () => {
    service.generateTimetable.mockResolvedValue({
      kind: 'OK',
      timetable: { id: 'version-id', status: 'DRAFT', generatedAt: '2026-12-13T12:00:00.000Z' },
      entryCount: 18,
      searchNodes: 22,
      validation: { valid: true, issueCount: 0, issues: [] },
    });
    const response = await request(app()).post('/api/v1/timetables/version-id/generate');
    expect(response.status).toBe(200);
    expect(response.body.entryCount).toBe(18);
    expect(response.body.validation.valid).toBe(true);
    expect(service.generateTimetable).toHaveBeenCalledWith(expect.objectContaining({ collegeId: auth.collegeId, role: 'ADMIN' }), 'version-id');
  });

  it('prevents teachers from generating timetables', async () => {
    auth.role = 'TEACHER';
    const response = await request(app()).post('/api/v1/timetables/version-id/generate');
    expect(response.status).toBe(403);
    expect(service.generateTimetable).not.toHaveBeenCalled();
  });

  it('returns a conflict when weekly requirements are incomplete', async () => {
    service.generateTimetable.mockResolvedValue({ kind: 'MISSING_REQUIREMENTS', message: 'Configure all weekly requirements.', teachingAssignmentIds: ['assignment-id'] });
    const response = await request(app()).post('/api/v1/timetables/version-id/generate');
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('WEEKLY_REQUIREMENTS_INCOMPLETE');
    expect(response.body.teachingAssignmentIds).toEqual(['assignment-id']);
  });

  it('returns a conflict when the timetable cannot be generated', async () => {
    service.generateTimetable.mockResolvedValue({ kind: 'GENERATION_FAILED', code: 'NO_VALID_ALLOCATION', message: 'No complete schedule is possible.' });
    const response = await request(app()).post('/api/v1/timetables/version-id/generate');
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('NO_VALID_ALLOCATION');
  });
});
