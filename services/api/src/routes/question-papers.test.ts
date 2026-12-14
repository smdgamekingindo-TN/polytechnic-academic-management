import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  role: 'TEACHER' as 'ADMIN' | 'HOD' | 'TEACHER',
  service: {
    listCourseOutcomes: vi.fn(),
    createCourseOutcome: vi.fn(),
    deleteCourseOutcome: vi.fn(),
    listQuestionBank: vi.fn(),
    createQuestionBankItem: vi.fn(),
    deleteQuestionBankItem: vi.fn(),
    listPaperPatterns: vi.fn(),
    createPaperPattern: vi.fn(),
    deletePaperPattern: vi.fn(),
    listQuestionPapers: vi.fn(),
    getQuestionPaper: vi.fn(),
    createQuestionPaper: vi.fn(),
    addPaperVersion: vi.fn(),
    generateQuestionPaper: vi.fn(),
    transitionQuestionPaper: vi.fn(),
  },
}));

vi.mock('../middleware/authentication.js', () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.auth = {
      id: '00000000-0000-4000-8000-000000000010',
      email: 'teacher@example.test',
      fullName: 'Teacher User',
      role: state.role,
      collegeId: '00000000-0000-4000-8000-000000000001',
      teacherId: '00000000-0000-4000-8000-000000000020',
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
vi.mock('../question-papers/service.js', () => state.service);

import { questionPaperRouter } from './question-papers.js';
import { errorHandler } from '../middleware/error-handler.js';

const app = () => {
  const a = express();
  a.use(express.json());
  a.use('/api/v1', questionPaperRouter);
  a.use(errorHandler);
  return a;
};

const subjectId = '00000000-0000-4000-8000-000000000030';
const paperId = '00000000-0000-4000-8000-000000000040';

describe('question paper routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.role = 'TEACHER';
  });

  it('creates Course Outcomes and Question Bank items without difficulty or answer key', async () => {
    state.service.createCourseOutcome.mockResolvedValue({ id: 'co-1', code: 'CO1', description: 'Understand OS' });
    const coRes = await request(app())
      .post(`/api/v1/curriculum-subjects/${subjectId}/course-outcomes`)
      .send({ code: 'CO1', description: 'Understand OS' });
    expect(coRes.status).toBe(201);

    state.service.createQuestionBankItem.mockResolvedValue({
      id: 'q-1', questionType: 'SHORT', prompt: 'Define process.', marks: 2,
    });
    const qRes = await request(app())
      .post('/api/v1/question-bank')
      .send({ subjectId, questionType: 'SHORT', prompt: 'Define process.', marks: 2 });
    expect(qRes.status).toBe(201);
  });

  it('handles Gemini AI unconfigured and success paper generation', async () => {
    state.service.generateQuestionPaper.mockResolvedValue({ kind: 'AI_NOT_CONFIGURED' });
    const unconfigured = await request(app())
      .post(`/api/v1/question-papers/${paperId}/generate`)
      .send({ useAi: true });
    expect(unconfigured.status).toBe(409);
    expect(unconfigured.body.error.code).toBe('GEMINI_NOT_CONFIGURED');

    state.service.generateQuestionPaper.mockResolvedValue({
      kind: 'OK',
      paper: { id: paperId, versions: [{ version: 2, generatedWithAi: true }] },
    });
    const ok = await request(app())
      .post(`/api/v1/question-papers/${paperId}/generate`)
      .send({ useAi: true });
    expect(ok.status).toBe(200);
    expect(ok.body.paper.versions[0].version).toBe(2);
  });

  it('enforces HOD/Admin role for optional paper approval', async () => {
    const denied = await request(app()).post(`/api/v1/question-papers/${paperId}/approve`);
    expect(denied.status).toBe(403);

    state.role = 'HOD';
    state.service.transitionQuestionPaper.mockResolvedValue({
      kind: 'OK',
      paper: { id: paperId, status: 'APPROVED' },
    });
    const allowed = await request(app()).post(`/api/v1/question-papers/${paperId}/approve`);
    expect(allowed.status).toBe(200);
    expect(allowed.body.paper.status).toBe('APPROVED');
  });
});
