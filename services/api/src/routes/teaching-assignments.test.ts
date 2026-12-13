import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db, auth } = vi.hoisted(() => ({
  db: {
    teachingAssignment: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
    teacher: { findFirst: vi.fn() }, subject: { findFirst: vi.fn() }, section: { findFirst: vi.fn() },
  },
  auth: { role: 'ADMIN' as 'ADMIN' | 'HOD' | 'TEACHER', collegeId: '00000000-0000-4000-8000-000000000001', branchIds: [] as string[], teacherId: null as string | null },
}));
vi.mock('../db/prisma.js', () => ({ prisma: db }));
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
import { teachingAssignmentRouter } from './teaching-assignments.js';
import { errorHandler } from '../middleware/error-handler.js';
const app = () => { const a = express(); a.use(express.json()); a.use('/api/v1', teachingAssignmentRouter); a.use(errorHandler); return a; };

describe('teaching assignment routes', () => {
  beforeEach(() => { vi.clearAllMocks(); auth.role = 'ADMIN'; auth.branchIds = []; auth.teacherId = null; });

  it('lists assignments within the college', async () => {
    db.teachingAssignment.findMany.mockResolvedValue([]);
    const response = await request(app()).get('/api/v1/teaching-assignments');
    expect(response.status).toBe(200);
    expect(db.teachingAssignment.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { section: { branch: { collegeId: auth.collegeId } } },
    }));
  });

  it('limits HOD listing to authorized branches', async () => {
    auth.role = 'HOD'; auth.branchIds = ['branch-a'];
    db.teachingAssignment.findMany.mockResolvedValue([]);
    const response = await request(app()).get('/api/v1/teaching-assignments');
    expect(response.status).toBe(200);
    expect(db.teachingAssignment.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { section: { branch: { collegeId: auth.collegeId }, branchId: { in: ['branch-a'] } } },
    }));
  });

  it('limits teachers to their own assignments', async () => {
    auth.role = 'TEACHER'; auth.teacherId = 'teacher-a';
    db.teachingAssignment.findMany.mockResolvedValue([]);
    const response = await request(app()).get('/api/v1/teaching-assignments');
    expect(response.status).toBe(200);
    expect(db.teachingAssignment.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { section: { branch: { collegeId: auth.collegeId } }, teacherId: 'teacher-a' },
    }));
  });

  it('rejects HOD branch filters outside scope', async () => {
    auth.role = 'HOD'; auth.branchIds = ['branch-a'];
    const response = await request(app()).get('/api/v1/teaching-assignments?branchId=branch-b');
    expect(response.status).toBe(403);
    expect(db.teachingAssignment.findMany).not.toHaveBeenCalled();
  });

  it('creates an assignment when all resources belong to the same branch and college', async () => {
    db.teacher.findFirst.mockResolvedValue({ id: 'teacher-a' });
    db.subject.findFirst.mockResolvedValue({ id: 'subject-a', branchId: 'branch-a' });
    db.section.findFirst.mockResolvedValue({ id: 'section-a', branchId: 'branch-a' });
    db.teachingAssignment.create.mockResolvedValue({ id: 'assignment-a' });
    const response = await request(app()).post('/api/v1/teaching-assignments').send({
      teacherId: '00000000-0000-4000-8000-000000000010', subjectId: '00000000-0000-4000-8000-000000000020', sectionId: '00000000-0000-4000-8000-000000000030',
    });
    expect(response.status).toBe(201);
  });

  it('rejects a subject and section from different branches', async () => {
    db.teacher.findFirst.mockResolvedValue({ id: 'teacher-a' });
    db.subject.findFirst.mockResolvedValue({ id: 'subject-a', branchId: 'branch-a' });
    db.section.findFirst.mockResolvedValue({ id: 'section-a', branchId: 'branch-b' });
    const response = await request(app()).post('/api/v1/teaching-assignments').send({
      teacherId: '00000000-0000-4000-8000-000000000010', subjectId: '00000000-0000-4000-8000-000000000020', sectionId: '00000000-0000-4000-8000-000000000030',
    });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('ASSIGNMENT_BRANCH_MISMATCH');
  });

  it('prevents HOD assignment creation', async () => {
    auth.role = 'HOD';
    const response = await request(app()).post('/api/v1/teaching-assignments').send({
      teacherId: '00000000-0000-4000-8000-000000000010', subjectId: '00000000-0000-4000-8000-000000000020', sectionId: '00000000-0000-4000-8000-000000000030',
    });
    expect(response.status).toBe(403);
  });

  it('returns conflict for duplicate assignments', async () => {
    db.teacher.findFirst.mockResolvedValue({ id: 'teacher-a' });
    db.subject.findFirst.mockResolvedValue({ id: 'subject-a', branchId: 'branch-a' });
    db.section.findFirst.mockResolvedValue({ id: 'section-a', branchId: 'branch-a' });
    db.teachingAssignment.create.mockRejectedValue({ code: 'P2002' });
    const response = await request(app()).post('/api/v1/teaching-assignments').send({
      teacherId: '00000000-0000-4000-8000-000000000010', subjectId: '00000000-0000-4000-8000-000000000020', sectionId: '00000000-0000-4000-8000-000000000030',
    });
    expect(response.status).toBe(409);
  });

  it('returns not found for assignments outside the college', async () => {
    db.teachingAssignment.deleteMany.mockResolvedValue({ count: 0 });
    const response = await request(app()).delete('/api/v1/teaching-assignments/assignment-a');
    expect(response.status).toBe(404);
  });
});
