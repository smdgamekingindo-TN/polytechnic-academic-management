import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { authenticate } from '../middleware/authentication.js';
import { RequestValidationError } from '../middleware/validation.js';
import {
  getCoAttainmentReport,
  getFacultyWorkloadReport,
  getSectionAttendanceSummary,
  getSemesterSummaryReport,
  getStudentAttendanceHistory,
  getStudentMarksReport,
  getSubjectAttendanceSummary,
  getSubjectMarksReport,
} from '../reports/service.js';

const router = Router();
const querySchema = z.object({
  sectionId: z.string().uuid(),
  threshold: z.coerce.number().min(0).max(100).optional(),
});
const studentQuerySchema = z.object({
  studentId: z.string().uuid(),
  threshold: z.coerce.number().min(0).max(100).optional(),
});
const assignmentQuerySchema = z.object({
  teachingAssignmentId: z.string().uuid(),
  threshold: z.coerce.number().min(0).max(100).optional(),
});

async function resolveThreshold(collegeId: string, override?: number): Promise<number> {
  if (override !== undefined) return override;
  const college = await prisma.college.findUnique({
    where: { id: collegeId },
    select: { attendanceThresholdPercent: true },
  });
  return college?.attendanceThresholdPercent ?? 75;
}

router.use(authenticate);

router.get('/reports/attendance-summary', async (request, response, next) => {
  const parsed = querySchema.safeParse({
    sectionId: request.query.sectionId,
    threshold: request.query.threshold,
  });
  if (!parsed.success) {
    next(new RequestValidationError(parsed.error.issues));
    return;
  }

  const threshold = await resolveThreshold(request.auth!.collegeId, parsed.data.threshold);
  const report = await getSectionAttendanceSummary({
    collegeId: request.auth!.collegeId,
    role: request.auth!.role,
    branchIds: request.auth!.branchIds,
    teacherId: request.auth!.teacherId,
    sectionId: parsed.data.sectionId,
    threshold,
  });

  if (!report) {
    response.status(404).json({
      error: {
        code: 'SECTION_NOT_FOUND',
        message: 'The section was not found in your accessible scope.',
      },
    });
    return;
  }

  response.status(200).json({ report });
});

router.get('/reports/student-attendance', async (request, response, next) => {
  const parsed = studentQuerySchema.safeParse({
    studentId: request.query.studentId,
    threshold: request.query.threshold,
  });
  if (!parsed.success) {
    next(new RequestValidationError(parsed.error.issues));
    return;
  }

  const threshold = await resolveThreshold(request.auth!.collegeId, parsed.data.threshold);
  const report = await getStudentAttendanceHistory({
    collegeId: request.auth!.collegeId,
    role: request.auth!.role,
    branchIds: request.auth!.branchIds,
    teacherId: request.auth!.teacherId,
    studentId: parsed.data.studentId,
    threshold,
  });

  if (!report) {
    response.status(404).json({
      error: { code: 'STUDENT_NOT_FOUND', message: 'The student was not found in your accessible scope.' },
    });
    return;
  }

  response.status(200).json({ report });
});

router.get('/reports/subject-attendance', async (request, response, next) => {
  const parsed = assignmentQuerySchema.safeParse({
    teachingAssignmentId: request.query.teachingAssignmentId,
    threshold: request.query.threshold,
  });
  if (!parsed.success) {
    next(new RequestValidationError(parsed.error.issues));
    return;
  }

  const threshold = await resolveThreshold(request.auth!.collegeId, parsed.data.threshold);
  const report = await getSubjectAttendanceSummary({
    collegeId: request.auth!.collegeId,
    role: request.auth!.role,
    branchIds: request.auth!.branchIds,
    teacherId: request.auth!.teacherId,
    teachingAssignmentId: parsed.data.teachingAssignmentId,
    threshold,
  });

  if (!report) {
    response.status(404).json({
      error: { code: 'TEACHING_ASSIGNMENT_NOT_FOUND', message: 'The teaching assignment was not found in your accessible scope.' },
    });
    return;
  }

  response.status(200).json({ report });
});

router.get('/reports/subject-marks', async (request, response, next) => {
  const parsed = assignmentQuerySchema.safeParse({
    teachingAssignmentId: request.query.teachingAssignmentId,
  });
  if (!parsed.success) {
    next(new RequestValidationError(parsed.error.issues));
    return;
  }

  const report = await getSubjectMarksReport({
    collegeId: request.auth!.collegeId,
    role: request.auth!.role,
    branchIds: request.auth!.branchIds,
    teacherId: request.auth!.teacherId,
    teachingAssignmentId: parsed.data.teachingAssignmentId,
  });

  if (!report) {
    response.status(404).json({
      error: { code: 'TEACHING_ASSIGNMENT_NOT_FOUND', message: 'The teaching assignment was not found in your accessible scope.' },
    });
    return;
  }

  response.status(200).json({ report });
});

router.get('/reports/student-marks', async (request, response, next) => {
  const parsed = studentQuerySchema.safeParse({
    studentId: request.query.studentId,
  });
  if (!parsed.success) {
    next(new RequestValidationError(parsed.error.issues));
    return;
  }

  const report = await getStudentMarksReport({
    collegeId: request.auth!.collegeId,
    role: request.auth!.role,
    branchIds: request.auth!.branchIds,
    teacherId: request.auth!.teacherId,
    studentId: parsed.data.studentId,
  });

  if (!report) {
    response.status(404).json({
      error: { code: 'STUDENT_NOT_FOUND', message: 'The student was not found in your accessible scope.' },
    });
    return;
  }

  response.status(200).json({ report });
});

router.get('/reports/faculty-workload', async (request, response) => {
  const report = await getFacultyWorkloadReport({
    collegeId: request.auth!.collegeId,
    role: request.auth!.role,
    branchIds: request.auth!.branchIds,
    teacherId: request.auth!.teacherId,
  });
  response.status(200).json({ report });
});

router.get('/reports/semester-summary', async (request, response, next) => {
  const parsed = z.object({ semesterId: z.string().uuid() }).safeParse({
    semesterId: request.query.semesterId,
  });
  if (!parsed.success) {
    next(new RequestValidationError(parsed.error.issues));
    return;
  }
  const report = await getSemesterSummaryReport({
    collegeId: request.auth!.collegeId,
    role: request.auth!.role,
    branchIds: request.auth!.branchIds,
    semesterId: parsed.data.semesterId,
  });
  response.status(200).json({ report });
});

router.get('/reports/co-attainment', async (request, response, next) => {
  const parsed = assignmentQuerySchema.safeParse({
    teachingAssignmentId: request.query.teachingAssignmentId,
  });
  if (!parsed.success) {
    next(new RequestValidationError(parsed.error.issues));
    return;
  }
  const report = await getCoAttainmentReport({
    collegeId: request.auth!.collegeId,
    role: request.auth!.role,
    branchIds: request.auth!.branchIds,
    teacherId: request.auth!.teacherId,
    teachingAssignmentId: parsed.data.teachingAssignmentId,
  });
  if (!report) {
    response.status(404).json({
      error: { code: 'TEACHING_ASSIGNMENT_NOT_FOUND', message: 'The teaching assignment was not found in your accessible scope.' },
    });
    return;
  }
  response.status(200).json({ report });
});

export { router as reportsRouter };
