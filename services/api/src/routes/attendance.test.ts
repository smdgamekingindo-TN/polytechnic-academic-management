import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, service } = vi.hoisted(() => ({
  auth: { role: 'TEACHER' as 'ADMIN' | 'HOD' | 'TEACHER', collegeId: '00000000-0000-4000-8000-000000000001', branchIds: ['00000000-0000-4000-8000-000000000002'], teacherId: '00000000-0000-4000-8000-000000000003' as string | null },
  service: { listAttendanceSessions: vi.fn(), getAttendanceSession: vi.fn(), createAttendanceSession: vi.fn(), correctAttendanceRecord: vi.fn() },
}));
vi.mock('../middleware/authentication.js', () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.auth = { id: '00000000-0000-4000-8000-000000000010', email: 'teacher@example.test', fullName: 'Teacher', role: auth.role, collegeId: auth.collegeId, teacherId: auth.teacherId, branchIds: auth.branchIds };
    next();
  },
}));
vi.mock('../attendance/service.js', () => service);
import { attendanceRouter } from './attendance.js';
import { errorHandler } from '../middleware/error-handler.js';

const app = () => { const a = express(); a.use(express.json()); a.use('/api/v1', attendanceRouter); a.use(errorHandler); return a; };
const assignmentId = '00000000-0000-4000-8000-000000000020';
const studentId = '00000000-0000-4000-8000-000000000030';

describe('manual attendance routes', () => {
  beforeEach(() => { vi.clearAllMocks(); auth.role = 'TEACHER'; });

  it('lists sessions using authenticated college and assignment scope', async () => {
    service.listAttendanceSessions.mockResolvedValue([]);
    const response = await request(app()).get('/api/v1/attendance-sessions?sectionId=section-a&date=2026-12-13');
    expect(response.status).toBe(200);
    expect(service.listAttendanceSessions).toHaveBeenCalledWith(expect.objectContaining({
      collegeId: auth.collegeId, role: 'TEACHER', teacherId: auth.teacherId, sectionId: 'section-a', attendanceDate: '2026-12-13',
    }));
  });

  it('creates a manual attendance session and derives its creator from authentication', async () => {
    service.createAttendanceSession.mockResolvedValue({ kind: 'CREATED', sessionId: 'session-a' });
    const response = await request(app()).post('/api/v1/attendance-sessions').send({
      teachingAssignmentId: assignmentId, attendanceDate: '2026-12-13',
      clientRequestId: '00000000-0000-4000-8000-000000000099',
      records: [{ studentId, status: 'PRESENT' }],
    });
    expect(response.status).toBe(201);
    expect(service.createAttendanceSession).toHaveBeenCalledWith(expect.objectContaining({ clientRequestId: '00000000-0000-4000-8000-000000000099' }));
    expect(response.body.sessionId).toBe('session-a');
    expect(service.createAttendanceSession).toHaveBeenCalledWith(expect.objectContaining({
      userId: '00000000-0000-4000-8000-000000000010', collegeId: auth.collegeId, teacherId: auth.teacherId,
    }));
  });

  it('returns the original session for an idempotent replay', async () => {
    service.createAttendanceSession.mockResolvedValue({ kind: 'REPLAYED', sessionId: 'session-original' });
    const response = await request(app()).post('/api/v1/attendance-sessions').send({
      teachingAssignmentId: assignmentId, attendanceDate: '2026-12-13',
      clientRequestId: '00000000-0000-4000-8000-000000000099',
      records: [{ studentId, status: 'PRESENT' }],
    });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ sessionId: 'session-original', replayed: true });
  });

  it('rejects reuse of an idempotency key with a different register', async () => {
    service.createAttendanceSession.mockResolvedValue({ kind: 'IDEMPOTENCY_CONFLICT' });
    const response = await request(app()).post('/api/v1/attendance-sessions').send({
      teachingAssignmentId: assignmentId, attendanceDate: '2026-12-13',
      clientRequestId: '00000000-0000-4000-8000-000000000099',
      records: [{ studentId, status: 'PRESENT' }],
    });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('ATTENDANCE_IDEMPOTENCY_CONFLICT');
  });

  it('rejects invalid dates and empty attendance registers', async () => {
    const invalidDate = await request(app()).post('/api/v1/attendance-sessions').send({
      teachingAssignmentId: assignmentId, attendanceDate: '2026-02-31', records: [{ studentId, status: 'PRESENT' }],
    });
    expect(invalidDate.status).toBe(400);
    const empty = await request(app()).post('/api/v1/attendance-sessions').send({
      teachingAssignmentId: assignmentId, attendanceDate: '2026-12-13', records: [],
    });
    expect(empty.status).toBe(400);
    expect(service.createAttendanceSession).not.toHaveBeenCalled();
  });

  it('rejects unknown attendance statuses', async () => {
    const response = await request(app()).post('/api/v1/attendance-sessions').send({
      teachingAssignmentId: assignmentId, attendanceDate: '2026-12-13',
      records: [{ studentId, status: 'LATE' }],
    });
    expect(response.status).toBe(400);
  });

  it('requires a reason for every correction', async () => {
    const response = await request(app()).patch('/api/v1/attendance-records/00000000-0000-4000-8000-000000000040').send({ status: 'ABSENT' });
    expect(response.status).toBe(400);
    expect(service.correctAttendanceRecord).not.toHaveBeenCalled();
  });

  it('records correction reason and derives correction actor from authentication', async () => {
    service.correctAttendanceRecord.mockResolvedValue({ kind: 'UPDATED', record: { id: 'record-a', status: 'ABSENT' } });
    const response = await request(app()).patch('/api/v1/attendance-records/00000000-0000-4000-8000-000000000040').send({
      status: 'ABSENT', reason: 'Verified against signed register',
    });
    expect(response.status).toBe(200);
    expect(service.correctAttendanceRecord).toHaveBeenCalledWith(expect.objectContaining({
      userId: '00000000-0000-4000-8000-000000000010', reason: 'Verified against signed register', status: 'ABSENT',
    }));
  });

  it('returns not found for a session outside the authenticated scope', async () => {
    service.getAttendanceSession.mockResolvedValue(null);
    const response = await request(app()).get('/api/v1/attendance-sessions/00000000-0000-4000-8000-000000000050');
    expect(response.status).toBe(404);
  });

  it('rejects malformed date query parameters when listing attendance sessions', async () => {
    const response = await request(app()).get('/api/v1/attendance-sessions?date=not-a-date');
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(service.listAttendanceSessions).not.toHaveBeenCalled();
  });
});
