import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authentication.js';
import { RequestValidationError, validateBody } from '../middleware/validation.js';
import { correctAttendanceRecord, createAttendanceSession, getAttendanceSession, listAttendanceSessions } from '../attendance/service.js';

const router = Router();
const statusSchema = z.enum(['PRESENT', 'ABSENT']);
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Expected a valid date in YYYY-MM-DD format.');
const createSchema = z.object({
  teachingAssignmentId: z.string().uuid(),
  attendanceDate: dateSchema,
  clientRequestId: z.string().uuid().optional(),
  records: z.array(z.object({ studentId: z.string().uuid(), status: statusSchema })).min(1).max(500),
});
const correctionSchema = z.object({
  status: statusSchema,
  reason: z.string().trim().min(3).max(500),
});
const isPrismaCode = (error: unknown, code: string) => typeof error === 'object' && error !== null && 'code' in error && error.code === code;

router.use(authenticate);

router.get('/attendance-sessions', async (request, response, next) => {
  let attendanceDate: string | undefined;
  if (request.query.date !== undefined) {
    const parsedDate = dateSchema.safeParse(request.query.date);
    if (!parsedDate.success) {
      next(new RequestValidationError(parsedDate.error.issues));
      return;
    }
    attendanceDate = parsedDate.data;
  }

  const sessions = await listAttendanceSessions({
    collegeId: request.auth!.collegeId, role: request.auth!.role, branchIds: request.auth!.branchIds,
    teacherId: request.auth!.teacherId,
    ...(typeof request.query.sectionId === 'string' ? { sectionId: request.query.sectionId } : {}),
    ...(attendanceDate ? { attendanceDate } : {}),
  });
  response.status(200).json({ sessions });
});

router.get('/attendance-sessions/:sessionId', async (request, response) => {
  const session = await getAttendanceSession({
    collegeId: request.auth!.collegeId, role: request.auth!.role, branchIds: request.auth!.branchIds,
    teacherId: request.auth!.teacherId, sessionId: request.params.sessionId!,
  });
  if (!session) {
    response.status(404).json({ error: { code: 'ATTENDANCE_SESSION_NOT_FOUND', message: 'The attendance session was not found in your accessible scope.' } });
    return;
  }
  response.status(200).json({ session });
});

router.post('/attendance-sessions', validateBody(createSchema), async (request, response) => {
  try {
    const result = await createAttendanceSession({
      ...request.body, collegeId: request.auth!.collegeId, userId: request.auth!.id,
      role: request.auth!.role, branchIds: request.auth!.branchIds, teacherId: request.auth!.teacherId,
    });
    if (result.kind === 'NOT_FOUND') {
      response.status(404).json({ error: { code: 'TEACHING_ASSIGNMENT_NOT_FOUND', message: 'The teaching assignment was not found in your accessible scope.' } });
      return;
    }
    if (result.kind === 'DUPLICATE_STUDENTS') {
      response.status(400).json({ error: { code: 'DUPLICATE_ATTENDANCE_STUDENTS', message: 'A student can appear only once in an attendance session.' } });
      return;
    }
    if (result.kind === 'STUDENT_OUTSIDE_SECTION') {
      response.status(400).json({ error: { code: 'STUDENT_OUTSIDE_SECTION', message: 'Every attendance student must be enrolled in the assigned section.' } });
      return;
    }
    if (result.kind === 'IDEMPOTENCY_CONFLICT') {
      response.status(409).json({ error: { code: 'ATTENDANCE_IDEMPOTENCY_CONFLICT', message: 'This request key was already used for a different attendance register.' } });
      return;
    }
    response.status(result.kind === 'REPLAYED' ? 200 : 201).json({ sessionId: result.sessionId, replayed: result.kind === 'REPLAYED' });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'DUPLICATE_ATTENDANCE_RECORD', message: 'An attendance record already exists for a student in this session.' } });
      return;
    }
    throw error;
  }
});

router.patch('/attendance-records/:recordId', validateBody(correctionSchema), async (request, response) => {
  const result = await correctAttendanceRecord({
    ...request.body, collegeId: request.auth!.collegeId, userId: request.auth!.id,
    role: request.auth!.role, branchIds: request.auth!.branchIds, teacherId: request.auth!.teacherId,
    recordId: request.params.recordId!,
  });
  if (result.kind === 'NOT_FOUND') {
    response.status(404).json({ error: { code: 'ATTENDANCE_RECORD_NOT_FOUND', message: 'The attendance record was not found in your accessible scope.' } });
    return;
  }
  if (result.kind === 'UNCHANGED') {
    response.status(200).json({ message: 'Attendance already has the requested status.' });
    return;
  }
  response.status(200).json({ record: result.record });
});

export { router as attendanceRouter };
