import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, service } = vi.hoisted(() => ({
  auth: { role: 'TEACHER' as 'ADMIN' | 'HOD' | 'TEACHER', collegeId: '00000000-0000-4000-8000-000000000001', branchIds: ['00000000-0000-4000-8000-000000000002'], teacherId: '00000000-0000-4000-8000-000000000003' as string | null },
  service: {
    listAssessments: vi.fn(), getAssessment: vi.fn(), createAssessment: vi.fn(), saveMarks: vi.fn(), finalizeAssessment: vi.fn(),
    getAssessmentQuestions: vi.fn(), saveAssessmentQuestions: vi.fn(), saveQuestionMarks: vi.fn(),
  },
}));
vi.mock('../middleware/authentication.js', () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.auth = { id: '00000000-0000-4000-8000-000000000010', email: 'teacher@example.test', fullName: 'Teacher', role: auth.role, collegeId: auth.collegeId, teacherId: auth.teacherId, branchIds: auth.branchIds };
    next();
  },
  requireRoles: (...roles: string[]) => (_req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!roles.includes(auth.role)) { res.status(403).json({ error: { code: 'FORBIDDEN' } }); return; }
    next();
  },
}));
vi.mock('../marks/service.js', () => service);
import { marksRouter } from './marks.js';
import { errorHandler } from '../middleware/error-handler.js';

const app = () => { const a = express(); a.use(express.json()); a.use('/api/v1', marksRouter); a.use(errorHandler); return a; };
const assignmentId = '00000000-0000-4000-8000-000000000020';
const assessmentId = '00000000-0000-4000-8000-000000000021';
const studentId = '00000000-0000-4000-8000-000000000030';

describe('marks assessment routes', () => {
  beforeEach(() => { vi.clearAllMocks(); auth.role = 'TEACHER'; });

  it('lists assessments within the requested teaching assignment and authenticated scope', async () => {
    service.listAssessments.mockResolvedValue([]);
    const response = await request(app()).get(`/api/v1/teaching-assignments/${assignmentId}/assessments`);
    expect(response.status).toBe(200);
    expect(service.listAssessments).toHaveBeenCalledWith(expect.objectContaining({
      collegeId: auth.collegeId, role: 'TEACHER', teacherId: auth.teacherId, teachingAssignmentId: assignmentId,
    }));
  });

  it('creates an assessment with the authenticated actor', async () => {
    service.createAssessment.mockResolvedValue({ id: assessmentId, title: 'Mid 1' });
    const response = await request(app()).post(`/api/v1/teaching-assignments/${assignmentId}/assessments`).send({
      title: 'Mid 1', category: 'INTERNAL', maxMarks: 20, assessmentDate: '2026-12-14',
    });
    expect(response.status).toBe(201);
    expect(service.createAssessment).toHaveBeenCalledWith(expect.objectContaining({
      userId: '00000000-0000-4000-8000-000000000010', teachingAssignmentId: assignmentId, maxMarks: 20,
    }));
  });

  it('rejects invalid assessment maximums and dates', async () => {
    const invalidMax = await request(app()).post(`/api/v1/teaching-assignments/${assignmentId}/assessments`).send({
      title: 'Mid 1', category: 'INTERNAL', maxMarks: 0,
    });
    const invalidDate = await request(app()).post(`/api/v1/teaching-assignments/${assignmentId}/assessments`).send({
      title: 'Mid 1', category: 'INTERNAL', maxMarks: 20, assessmentDate: '2026-02-31',
    });
    expect(invalidMax.status).toBe(400);
    expect(invalidDate.status).toBe(400);
    expect(service.createAssessment).not.toHaveBeenCalled();
  });

  it('saves draft marks for students in the authenticated assignment scope', async () => {
    service.saveMarks.mockResolvedValue({ kind: 'OK' });
    const clientRequestId = '00000000-0000-4000-8000-000000000099';
    const response = await request(app()).put(`/api/v1/assessments/${assessmentId}/marks`).send({
      clientRequestId,
      entries: [{ studentId, marks: 17.5 }],
    });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ saved: 1 });
    expect(service.saveMarks).toHaveBeenCalledWith(expect.objectContaining({
      userId: '00000000-0000-4000-8000-000000000010', assessmentId, clientRequestId, entries: [{ studentId, marks: 17.5 }],
    }));
  });

  it('acknowledges an exact retry without applying marks twice', async () => {
    service.saveMarks.mockResolvedValue({ kind: 'REPLAYED' });
    const response = await request(app()).put(`/api/v1/assessments/${assessmentId}/marks`).send({
      clientRequestId: '00000000-0000-4000-8000-000000000099',
      entries: [{ studentId, marks: 17.5 }],
    });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ saved: 1, replayed: true });
  });

  it('returns a conflict when an idempotency key is reused for different marks', async () => {
    service.saveMarks.mockResolvedValue({ kind: 'IDEMPOTENCY_CONFLICT' });
    const response = await request(app()).put(`/api/v1/assessments/${assessmentId}/marks`).send({
      clientRequestId: '00000000-0000-4000-8000-000000000099',
      entries: [{ studentId, marks: 18 }],
    });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('MARKS_IDEMPOTENCY_CONFLICT');
  });

  it('returns a reload-and-review conflict for concurrent mark insertion', async () => {
    service.saveMarks.mockResolvedValue({ kind: 'CONCURRENT_CONFLICT' });
    const response = await request(app()).put(`/api/v1/assessments/${assessmentId}/marks`).send({
      clientRequestId: '00000000-0000-4000-8000-000000000099',
      entries: [{ studentId, marks: 18 }],
    });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('MARKS_CONCURRENT_CONFLICT');
    expect(response.body.error.message).toContain('Reload the assessment');
  });

  it('rejects malformed idempotency keys', async () => {
    const response = await request(app()).put(`/api/v1/assessments/${assessmentId}/marks`).send({
      clientRequestId: 'not-a-uuid',
      entries: [{ studentId, marks: 18 }],
    });
    expect(response.status).toBe(400);
    expect(service.saveMarks).not.toHaveBeenCalled();
  });

  it('rejects duplicate students and malformed mark entries at the request boundary', async () => {
    service.saveMarks.mockResolvedValue({ kind: 'DUPLICATE_STUDENTS' });
    const duplicate = await request(app()).put(`/api/v1/assessments/${assessmentId}/marks`).send({
      entries: [{ studentId, marks: 10 }, { studentId, marks: 12 }],
    });
    const malformed = await request(app()).put(`/api/v1/assessments/${assessmentId}/marks`).send({
      entries: [{ studentId: 'not-a-uuid', marks: -1 }],
    });
    expect(duplicate.status).toBe(400);
    expect(duplicate.body.error.code).toBe('DUPLICATE_MARK_STUDENTS');
    expect(service.saveMarks).toHaveBeenCalledTimes(1);
    expect(malformed.status).toBe(400);
  });

  it('returns service validation errors for marks outside the assessment maximum', async () => {
    service.saveMarks.mockResolvedValue({ kind: 'INVALID_MARKS' });
    const response = await request(app()).put(`/api/v1/assessments/${assessmentId}/marks`).send({
      entries: [{ studentId, marks: 25 }],
    });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('MARKS_OUT_OF_RANGE');
  });

  it('requires a manager role to finalize assessments', async () => {
    const denied = await request(app()).post(`/api/v1/assessments/${assessmentId}/finalize`);
    expect(denied.status).toBe(403);
    expect(service.finalizeAssessment).not.toHaveBeenCalled();
    auth.role = 'ADMIN';
    service.finalizeAssessment.mockResolvedValue({ kind: 'OK', assessment: { id: assessmentId, status: 'FINALIZED' } });
    const allowed = await request(app()).post(`/api/v1/assessments/${assessmentId}/finalize`);
    expect(allowed.status).toBe(200);
    expect(service.finalizeAssessment).toHaveBeenCalledWith(expect.objectContaining({
      collegeId: auth.collegeId, assessmentId, userId: '00000000-0000-4000-8000-000000000010',
    }));
  });

  it('does not finalize until every enrolled student has a mark', async () => {
    auth.role = 'HOD';
    service.finalizeAssessment.mockResolvedValue({ kind: 'INCOMPLETE' });
    const response = await request(app()).post(`/api/v1/assessments/${assessmentId}/finalize`);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('MARKS_INCOMPLETE');
  });

  it('exports assessment marks as CSV with formula-injection protection', async () => {
    service.getAssessment.mockResolvedValue({
      id: assessmentId,
      maxMarks: 20,
      status: 'FINALIZED',
      entries: [
        { student: { pin: '26CS001', fullName: '=BAD()' }, marks: 18 },
      ],
    });
    const response = await request(app()).get(`/api/v1/assessments/${assessmentId}/export`);
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/csv');
    expect(response.text).toContain("26CS001,'=BAD(),18,20,FINALIZED");
  });

  it('configures question-wise blueprint and saves question marks', async () => {
    service.saveAssessmentQuestions.mockResolvedValue({
      kind: 'OK',
      questions: [{ id: '00000000-0000-4000-8000-000000000050', questionNumber: 1, label: 'Q1a', maxMarks: 5 }],
    });
    const qRes = await request(app()).put(`/api/v1/assessments/${assessmentId}/questions`).send({
      questions: [{ questionNumber: 1, label: 'Q1a', maxMarks: 5 }],
    });
    expect(qRes.status).toBe(200);
    expect(qRes.body.questions).toHaveLength(1);

    service.saveQuestionMarks.mockResolvedValue({ kind: 'OK', updatedStudents: 1 });
    const mRes = await request(app()).put(`/api/v1/assessments/${assessmentId}/question-marks`).send({
      entries: [{ assessmentQuestionId: '00000000-0000-4000-8000-000000000050', studentId, marks: 4 }],
    });
    expect(mRes.status).toBe(200);
    expect(mRes.body.updatedStudents).toBe(1);
  });
});
