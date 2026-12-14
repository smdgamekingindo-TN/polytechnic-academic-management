import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, service, prismaMock } = vi.hoisted(() => ({
  auth: {
    role: 'HOD' as 'ADMIN' | 'HOD' | 'TEACHER',
    collegeId: '00000000-0000-4000-8000-000000000001',
    branchIds: ['00000000-0000-4000-8000-000000000002'],
    teacherId: null as string | null,
  },
  service: {
    getSectionAttendanceSummary: vi.fn(),
    getStudentAttendanceHistory: vi.fn(),
    getSubjectAttendanceSummary: vi.fn(),
    getSubjectMarksReport: vi.fn(),
    getStudentMarksReport: vi.fn(),
    getCoAttainmentReport: vi.fn(),
  },
  prismaMock: {
    college: { findUnique: vi.fn() },
  },
}));

vi.mock('../middleware/authentication.js', () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.auth = {
      id: '00000000-0000-4000-8000-000000000010',
      email: 'hod@example.test',
      fullName: 'HOD User',
      role: auth.role,
      collegeId: auth.collegeId,
      teacherId: auth.teacherId,
      branchIds: auth.branchIds,
    };
    next();
  },
}));
vi.mock('../reports/service.js', () => service);
vi.mock('../db/prisma.js', () => ({ prisma: prismaMock }));

import { reportsRouter } from './reports.js';
import { errorHandler } from '../middleware/error-handler.js';

const app = () => {
  const a = express();
  a.use('/api/v1', reportsRouter);
  a.use(errorHandler);
  return a;
};

const sectionId = '00000000-0000-4000-8000-000000000020';

describe('reports routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.college.findUnique.mockResolvedValue({ attendanceThresholdPercent: 75 });
  });

  it('rejects missing or non-UUID sectionId and out-of-range threshold', async () => {
    const missing = await request(app()).get('/api/v1/reports/attendance-summary');
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('VALIDATION_ERROR');

    const badThreshold = await request(app()).get(
      `/api/v1/reports/attendance-summary?sectionId=${sectionId}&threshold=150`,
    );
    expect(badThreshold.status).toBe(400);
    expect(service.getSectionAttendanceSummary).not.toHaveBeenCalled();
  });

  it('returns 404 when section is outside user scope', async () => {
    service.getSectionAttendanceSummary.mockResolvedValue(null);
    const response = await request(app()).get(
      `/api/v1/reports/attendance-summary?sectionId=${sectionId}`,
    );
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('SECTION_NOT_FOUND');
  });

  it('returns the attendance summary report with default 75% threshold', async () => {
    const report = {
      section: { id: sectionId, name: 'A', yearOfStudy: 1, branch: { id: 'b1', code: 'CM', name: 'Computer' } },
      threshold: 75,
      totalSessions: 4,
      totalStudents: 2,
      shortageCount: 1,
      students: [],
    };
    service.getSectionAttendanceSummary.mockResolvedValue(report);

    const response = await request(app()).get(
      `/api/v1/reports/attendance-summary?sectionId=${sectionId}`,
    );
    expect(response.status).toBe(200);
    expect(response.body.report).toEqual(report);
    expect(service.getSectionAttendanceSummary).toHaveBeenCalledWith(
      expect.objectContaining({ sectionId, threshold: 75, role: 'HOD' }),
    );
  });

  it('uses college configured attendance threshold and returns subject/student reports', async () => {
    prismaMock.college.findUnique.mockResolvedValue({ attendanceThresholdPercent: 80 });
    const assignmentId = '00000000-0000-4000-8000-000000000021';
    const studentId = '00000000-0000-4000-8000-000000000022';

    service.getSubjectAttendanceSummary.mockResolvedValue({
      threshold: 80,
      totalSessions: 2,
      shortageCount: 0,
      monthly: [],
      students: [],
    });
    const subRes = await request(app()).get(
      `/api/v1/reports/subject-attendance?teachingAssignmentId=${assignmentId}`,
    );
    expect(subRes.status).toBe(200);
    expect(service.getSubjectAttendanceSummary).toHaveBeenCalledWith(
      expect.objectContaining({ teachingAssignmentId: assignmentId, threshold: 80 }),
    );

    service.getStudentAttendanceHistory.mockResolvedValue({
      threshold: 80,
      overallPercentage: 85,
      subjects: [],
      recentRecords: [],
    });
    const stuRes = await request(app()).get(
      `/api/v1/reports/student-attendance?studentId=${studentId}`,
    );
    expect(stuRes.status).toBe(200);
    expect(stuRes.body.report.overallPercentage).toBe(85);

    service.getSubjectMarksReport.mockResolvedValue({ assessments: [], students: [] });
    const marksRes = await request(app()).get(
      `/api/v1/reports/subject-marks?teachingAssignmentId=${assignmentId}`,
    );
    expect(marksRes.status).toBe(200);

    service.getStudentMarksReport.mockResolvedValue({ student: { id: studentId }, entries: [] });
    const stuMarksRes = await request(app()).get(
      `/api/v1/reports/student-marks?studentId=${studentId}`,
    );
    expect(stuMarksRes.status).toBe(200);

    service.getCoAttainmentReport.mockResolvedValue({
      hasQuestionMarks: true,
      outcomes: [{ code: 'CO1', attainmentPercentage: 82.5 }],
    });
    const coRes = await request(app()).get(
      `/api/v1/reports/co-attainment?teachingAssignmentId=${assignmentId}`,
    );
    expect(coRes.status).toBe(200);
    expect(coRes.body.report.outcomes[0].code).toBe('CO1');
  });
});
