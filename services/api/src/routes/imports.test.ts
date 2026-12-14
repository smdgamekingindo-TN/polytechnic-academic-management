import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, service } = vi.hoisted(() => ({
  auth: {
    role: 'ADMIN' as 'ADMIN' | 'HOD' | 'TEACHER',
    collegeId: '00000000-0000-4000-8000-000000000001',
    branchIds: ['00000000-0000-4000-8000-000000000002'],
  },
  service: { createStudent: vi.fn(), listStudents: vi.fn(), createTeacher: vi.fn(), listTeachers: vi.fn() },
}));

vi.mock('../middleware/authentication.js', () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.auth = {
      id: '00000000-0000-4000-8000-000000000010',
      email: 'admin@example.test',
      fullName: 'College Admin',
      role: auth.role,
      collegeId: auth.collegeId,
      teacherId: null,
      branchIds: auth.branchIds,
    };
    next();
  },
  requireRoles: (...roles: Array<'ADMIN' | 'HOD' | 'TEACHER'>) =>
    (req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (!req.auth || !roles.includes(req.auth.role)) {
        res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient permissions.' } });
        return;
      }
      next();
    },
}));
vi.mock('../students/service.js', () => ({ createStudent: service.createStudent, listStudents: service.listStudents }));
vi.mock('../teachers/service.js', () => ({ createTeacher: service.createTeacher, listTeachers: service.listTeachers }));

import { importRouter } from './imports.js';
import { errorHandler } from '../middleware/error-handler.js';

const app = () => {
  const instance = express();
  instance.use(express.json());
  instance.use('/api/v1', importRouter);
  instance.use(errorHandler);
  return instance;
};

const academicYearId = '00000000-0000-4000-8000-000000000020';
const sectionId = '00000000-0000-4000-8000-000000000030';

describe('bulk import routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.role = 'ADMIN';
    service.createStudent.mockResolvedValue({ id: 'student-id' });
    service.createTeacher.mockResolvedValue({ id: 'teacher-id' });
  });

  it('imports valid students with authenticated college and role scope', async () => {
    const response = await request(app()).post('/api/v1/imports/students').send({
      academicYearId,
      sectionId,
      students: [{ pin: '26CS001', fullName: 'Student One' }],
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ imported: 1, rejected: 0 });
    expect(service.createStudent).toHaveBeenCalledWith({
      pin: '26CS001',
      fullName: 'Student One',
      academicYearId,
      sectionId,
      collegeId: auth.collegeId,
      role: 'ADMIN',
      branchIds: auth.branchIds,
    });
  });

  it('rejects duplicate student PINs in the same file without creating twice', async () => {
    const response = await request(app()).post('/api/v1/imports/students').send({
      academicYearId,
      sectionId,
      students: [
        { pin: '26CS001', fullName: 'Student One' },
        { pin: '26CS001', fullName: 'Duplicate Student' },
      ],
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ imported: 1, rejected: 1 });
    expect(response.body.results[1]).toMatchObject({ row: 3, status: 'rejected' });
    expect(service.createStudent).toHaveBeenCalledTimes(1);
  });

  it('reports existing student PIN conflicts and continues processing later rows', async () => {
    service.createStudent
      .mockRejectedValueOnce({ code: 'P2002' })
      .mockResolvedValueOnce({ id: 'student-two' });

    const response = await request(app()).post('/api/v1/imports/students').send({
      academicYearId,
      sectionId,
      students: [
        { pin: '26CS001', fullName: 'Existing Student' },
        { pin: '26CS002', fullName: 'New Student' },
      ],
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ imported: 1, rejected: 1 });
    expect(response.body.results[0].message).toContain('already exists');
    expect(service.createStudent).toHaveBeenCalledTimes(2);
  });

  it('rejects students outside an HOD branch scope through the existing service result', async () => {
    auth.role = 'HOD';
    service.createStudent.mockResolvedValueOnce(null);

    const response = await request(app()).post('/api/v1/imports/students').send({
      academicYearId,
      sectionId,
      students: [{ pin: '26CS003', fullName: 'Out of Scope Student' }],
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ imported: 0, rejected: 1 });
    expect(service.createStudent).toHaveBeenCalledWith(expect.objectContaining({ role: 'HOD', branchIds: auth.branchIds }));
  });

  it('rejects malformed student payloads before calling the service', async () => {
    const response = await request(app()).post('/api/v1/imports/students').send({
      academicYearId: 'not-a-uuid',
      sectionId,
      students: [{ pin: '', fullName: 'X' }],
    });

    expect(response.status).toBe(400);
    expect(service.createStudent).not.toHaveBeenCalled();
  });

  it('enforces the 500-row API batch limit', async () => {
    const students = Array.from({ length: 501 }, (_, index) => ({
      pin: `PIN-${index}`,
      fullName: `Student ${index}`,
    }));
    const response = await request(app()).post('/api/v1/imports/students').send({ academicYearId, sectionId, students });

    expect(response.status).toBe(400);
    expect(service.createStudent).not.toHaveBeenCalled();
  });

  it('allows only Admin to import teachers', async () => {
    auth.role = 'HOD';

    const response = await request(app()).post('/api/v1/imports/teachers').send({
      teachers: [{ teacherCode: 'T001', fullName: 'Teacher One' }],
    });

    expect(response.status).toBe(403);
    expect(service.createTeacher).not.toHaveBeenCalled();
  });

  it('imports teachers using the authenticated college and reports duplicate codes', async () => {
    service.createTeacher.mockRejectedValueOnce({ code: 'P2002' }).mockResolvedValueOnce({ id: 'teacher-two' });

    const response = await request(app()).post('/api/v1/imports/teachers').send({
      teachers: [
        { teacherCode: 'T001', fullName: 'Existing Teacher' },
        { teacherCode: 'T002', fullName: 'New Teacher' },
      ],
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ imported: 1, rejected: 1 });
    expect(response.body.results[0].message).toContain('already exists');
    expect(service.createTeacher).toHaveBeenNthCalledWith(2, {
      teacherCode: 'T002',
      fullName: 'New Teacher',
      collegeId: auth.collegeId,
    });
  });

  it('rejects duplicate teacher codes in the same file', async () => {
    const response = await request(app()).post('/api/v1/imports/teachers').send({
      teachers: [
        { teacherCode: 'T001', fullName: 'Teacher One' },
        { teacherCode: 't001', fullName: 'Duplicate Teacher' },
      ],
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ imported: 1, rejected: 1 });
    expect(service.createTeacher).toHaveBeenCalledTimes(1);
  });

  it('exports students and teachers as CSV with formula-injection protection', async () => {
    service.listStudents.mockResolvedValue([
      {
        pin: '26CS001',
        fullName: '=HYPERLINK("bad")',
        enrollments: [
          {
            academicYear: { name: '2026-27' },
            section: { name: 'A', branch: { code: 'CM' }, semester: { number: 1 } },
          },
        ],
      },
    ]);
    const studentRes = await request(app()).get('/api/v1/exports/students');
    expect(studentRes.status).toBe(200);
    expect(studentRes.headers['content-type']).toContain('text/csv');
    expect(studentRes.text).toContain("'=HYPERLINK");

    service.listTeachers.mockResolvedValue([
      {
        teacherCode: 'T001',
        fullName: 'Asha Rao',
        assignments: [{ subject: { code: 'CS101' }, section: { name: 'A', branch: { code: 'CM' } } }],
      },
    ]);
    const teacherRes = await request(app()).get('/api/v1/exports/teachers');
    expect(teacherRes.status).toBe(200);
    expect(teacherRes.text).toContain('T001,Asha Rao,CS101 (CM-A)');
  });
});
