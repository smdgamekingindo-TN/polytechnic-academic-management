import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, service } = vi.hoisted(() => ({
  auth: { role: 'ADMIN' as 'ADMIN' | 'HOD' | 'TEACHER', collegeId: '00000000-0000-4000-8000-000000000001', branchIds: [] as string[], teacherId: null as string | null },
  service: { listUnavailability: vi.fn(), createUnavailability: vi.fn(), deleteUnavailability: vi.fn() },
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
vi.mock('../timetable-availability/service.js', () => service);
import { timetableAvailabilityRouter } from './timetable-availability.js';
import { errorHandler } from '../middleware/error-handler.js';
const app = () => { const a = express(); a.use(express.json()); a.use('/api/v1', timetableAvailabilityRouter); a.use(errorHandler); return a; };

describe('timetable availability routes', () => {
  beforeEach(() => { vi.clearAllMocks(); auth.role = 'ADMIN'; auth.branchIds = []; auth.teacherId = null; });
  it('lists all college-scoped availability when no filter is provided', async () => {
    service.listUnavailability.mockResolvedValue([]);
    const response = await request(app()).get('/api/v1/timetable/unavailability');
    expect(response.status).toBe(200);
    expect(service.listUnavailability).toHaveBeenCalledWith(expect.objectContaining({ collegeId: auth.collegeId }), undefined, undefined);
  });
  it('rejects an invalid resourceId UUID when provided', async () => {
    const response = await request(app()).get('/api/v1/timetable/unavailability?resourceType=ROOM&resourceId=not-a-uuid');
    expect(response.status).toBe(400);
    expect(service.listUnavailability).not.toHaveBeenCalled();
  });
  it('lists recurring unavailability for a valid resource', async () => {
    service.listUnavailability.mockResolvedValue([]);
    const response = await request(app()).get('/api/v1/timetable/unavailability?resourceType=ROOM&resourceId=00000000-0000-4000-8000-000000000020');
    expect(response.status).toBe(200);
    expect(service.listUnavailability).toHaveBeenCalledWith(expect.objectContaining({ collegeId: auth.collegeId }), 'ROOM', '00000000-0000-4000-8000-000000000020');
  });
  it('creates an unavailability window', async () => {
    service.createUnavailability.mockResolvedValue({ kind: 'CREATED', record: { dayOfWeek: 1, startsAtMinute: 540, endsAtMinute: 600 } });
    const response = await request(app()).post('/api/v1/timetable/unavailability').send({ resourceType: 'TEACHER', resourceId: '00000000-0000-4000-8000-000000000020', dayOfWeek: 1, startsAtMinute: 540, endsAtMinute: 600 });
    expect(response.status).toBe(201);
    expect(service.createUnavailability).toHaveBeenCalledWith(expect.objectContaining({ resourceType: 'TEACHER', dayOfWeek: 1 }));
  });
  it('rejects invalid time ranges', async () => {
    const response = await request(app()).post('/api/v1/timetable/unavailability').send({ resourceType: 'ROOM', resourceId: '00000000-0000-4000-8000-000000000020', dayOfWeek: 1, startsAtMinute: 600, endsAtMinute: 540 });
    expect(response.status).toBe(400);
    expect(service.createUnavailability).not.toHaveBeenCalled();
  });
  it('does not allow teachers to create availability exceptions', async () => {
    auth.role = 'TEACHER';
    const response = await request(app()).post('/api/v1/timetable/unavailability').send({ resourceType: 'TEACHER', resourceId: '00000000-0000-4000-8000-000000000020', dayOfWeek: 1, startsAtMinute: 540, endsAtMinute: 600 });
    expect(response.status).toBe(403);
  });
});
