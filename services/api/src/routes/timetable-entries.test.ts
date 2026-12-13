import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, service } = vi.hoisted(() => ({
  auth: { role: 'ADMIN' as 'ADMIN' | 'HOD' | 'TEACHER', collegeId: '00000000-0000-4000-8000-000000000001', branchIds: [] as string[], teacherId: null as string | null },
  service: { createEntry: vi.fn(), updateEntry: vi.fn(), deleteEntry: vi.fn() },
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
vi.mock('../timetable-entries/service.js', () => service);
import { timetableEntryRouter } from './timetable-entries.js';
import { errorHandler } from '../middleware/error-handler.js';
const app = () => { const a = express(); a.use(express.json()); a.use('/api/v1', timetableEntryRouter); a.use(errorHandler); return a; };
const validEntry = { dayOfWeek: 1, periodSlotId: '00000000-0000-4000-8000-000000000001', teachingAssignmentId: '00000000-0000-4000-8000-000000000002', roomId: '00000000-0000-4000-8000-000000000003', sessionType: 'THEORY' };

describe('timetable entry routes', () => {
  beforeEach(() => { vi.clearAllMocks(); auth.role = 'ADMIN'; });
  it('creates a draft timetable entry', async () => {
    service.createEntry.mockResolvedValue({ kind: 'OK', entry: { id: 'entry-id' } });
    const response = await request(app()).post('/api/v1/timetables/version-id/entries').send(validEntry);
    expect(response.status).toBe(201);
    expect(service.createEntry).toHaveBeenCalledWith(expect.objectContaining({ collegeId: auth.collegeId }), 'version-id', validEntry);
  });
  it('rejects invalid weekdays before calling the service', async () => {
    const response = await request(app()).post('/api/v1/timetables/version-id/entries').send({ ...validEntry, dayOfWeek: 8 });
    expect(response.status).toBe(400);
    expect(service.createEntry).not.toHaveBeenCalled();
  });
  it('blocks teachers from manually editing timetable entries', async () => {
    auth.role = 'TEACHER';
    const response = await request(app()).post('/api/v1/timetables/version-id/entries').send(validEntry);
    expect(response.status).toBe(403);
    expect(service.createEntry).not.toHaveBeenCalled();
  });
  it('returns a specific conflict when the teacher is already scheduled', async () => {
    service.createEntry.mockResolvedValue({ kind: 'TEACHER_CONFLICT' });
    const response = await request(app()).post('/api/v1/timetables/version-id/entries').send(validEntry);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('TEACHER_TIMETABLE_CONFLICT');
  });
  it('returns a specific error when the slot is a break or invalid', async () => {
    service.createEntry.mockResolvedValue({ kind: 'INVALID_SLOT' });
    const response = await request(app()).post('/api/v1/timetables/version-id/entries').send(validEntry);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_PERIOD_SLOT');
  });
  it('only deletes entries from editable drafts', async () => {
    service.deleteEntry.mockResolvedValue(false);
    const response = await request(app()).delete('/api/v1/timetables/version-id/entries/entry-id');
    expect(response.status).toBe(404);
    expect(service.deleteEntry).toHaveBeenCalled();
  });
});
