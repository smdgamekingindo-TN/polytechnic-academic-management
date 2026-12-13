import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, service } = vi.hoisted(() => ({
  auth: { role: 'ADMIN' as 'ADMIN' | 'HOD' | 'TEACHER', collegeId: '00000000-0000-4000-8000-000000000001', branchIds: [] as string[], teacherId: null as string | null },
  service: { listTimetables: vi.fn(), createDraft: vi.fn(), getTimetable: vi.fn(), renameDraft: vi.fn(), deleteDraft: vi.fn() },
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
vi.mock('../timetable-versions/service.js', () => service);
import { timetableVersionRouter } from './timetable-versions.js';
import { errorHandler } from '../middleware/error-handler.js';

const app = () => { const a = express(); a.use(express.json()); a.use('/api/v1', timetableVersionRouter); a.use(errorHandler); return a; };

describe('timetable draft version routes', () => {
  beforeEach(() => { vi.clearAllMocks(); auth.role = 'ADMIN'; auth.branchIds = []; auth.teacherId = null; });

  it('lists timetable versions for a section in scope', async () => {
    service.listTimetables.mockResolvedValue({ kind: 'OK', timetables: [] });
    const response = await request(app()).get('/api/v1/sections/section-id/timetables');
    expect(response.status).toBe(200);
    expect(service.listTimetables).toHaveBeenCalledWith(expect.objectContaining({ collegeId: auth.collegeId }), 'section-id');
  });

  it('creates a draft and derives the creator from authentication', async () => {
    service.createDraft.mockResolvedValue({ kind: 'CREATED', timetable: { id: 'version-id', version: 1, status: 'DRAFT' } });
    const response = await request(app()).post('/api/v1/sections/section-id/timetables').send({ name: 'Initial draft', createdById: 'attacker' });
    expect(response.status).toBe(201);
    expect(service.createDraft).toHaveBeenCalledWith(expect.objectContaining({ userId: '00000000-0000-4000-8000-000000000010' }), 'section-id', 'Initial draft');
  });

  it('prevents teachers from creating drafts', async () => {
    auth.role = 'TEACHER';
    const response = await request(app()).post('/api/v1/sections/section-id/timetables').send({});
    expect(response.status).toBe(403);
    expect(service.createDraft).not.toHaveBeenCalled();
  });

  it('rejects invalid draft names', async () => {
    const response = await request(app()).post('/api/v1/sections/section-id/timetables').send({ name: '' });
    expect(response.status).toBe(400);
    expect(service.createDraft).not.toHaveBeenCalled();
  });

  it('allows only draft renaming through the service guard', async () => {
    service.renameDraft.mockResolvedValue({ kind: 'NOT_FOUND_OR_LOCKED' });
    const response = await request(app()).patch('/api/v1/timetables/version-id').send({ name: 'Changed' });
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('DRAFT_TIMETABLE_NOT_FOUND');
  });

  it('returns complete weekly timetable context for display', async () => {
    service.getTimetable.mockResolvedValue({
      kind: 'OK',
      timetable: {
        id: 'version-id', status: 'PUBLISHED', entries: [],
        weeklySchedule: { workingDays: [1, 2, 3, 4, 5], periodSlots: [{ sequence: 1, type: 'PERIOD' }, { sequence: 2, type: 'BREAK' }] },
      },
    });
    const response = await request(app()).get('/api/v1/timetables/version-id');
    expect(response.status).toBe(200);
    expect(response.body.timetable.weeklySchedule.workingDays).toEqual([1, 2, 3, 4, 5]);
    expect(response.body.timetable.weeklySchedule.periodSlots).toHaveLength(2);
  });

  it('returns timetable detail only inside the caller scope', async () => {
    service.getTimetable.mockResolvedValue({ kind: 'NOT_FOUND' });
    const response = await request(app()).get('/api/v1/timetables/foreign-version');
    expect(response.status).toBe(404);
  });

  it('does not delete a generated or published version', async () => {
    service.deleteDraft.mockResolvedValue(false);
    const response = await request(app()).delete('/api/v1/timetables/version-id');
    expect(response.status).toBe(404);
    expect(service.deleteDraft).toHaveBeenCalled();
  });
});
