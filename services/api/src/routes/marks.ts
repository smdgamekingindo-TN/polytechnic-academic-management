import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';
import * as service from '../marks/service.js';

const router = Router();
const scope = (request: import('express').Request) => ({
  collegeId: request.auth!.collegeId, role: request.auth!.role, branchIds: request.auth!.branchIds,
  teacherId: request.auth!.teacherId, userId: request.auth!.id,
});
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Expected a valid date in YYYY-MM-DD format.');
const createSchema = z.object({
  title: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(80),
  maxMarks: z.number().positive().max(999999.99),
  assessmentDate: dateSchema.optional(),
});
const marksSchema = z.object({
  clientRequestId: z.string().uuid().optional(),
  entries: z.array(z.object({
    studentId: z.string().uuid(),
    marks: z.number().min(0).max(999999.99),
    reason: z.string().trim().min(3).max(500).optional(),
  })).min(1).max(500),
});

router.use(authenticate);
router.get('/teaching-assignments/:assignmentId/assessments', async (request, response) => {
  const assessments = await service.listAssessments({ ...scope(request), teachingAssignmentId: request.params.assignmentId! });
  response.status(200).json({ assessments });
});
router.get('/assessments/:assessmentId', async (request, response) => {
  const assessment = await service.getAssessment({ ...scope(request), assessmentId: request.params.assessmentId! });
  if (!assessment) { response.status(404).json({ error: { code: 'ASSESSMENT_NOT_FOUND', message: 'The assessment was not found in your accessible scope.' } }); return; }
  response.status(200).json({ assessment });
});
router.get('/assessments/:assessmentId/export', async (request, response) => {
  const assessment = await service.getAssessment({ ...scope(request), assessmentId: request.params.assessmentId! });
  if (!assessment) { response.status(404).json({ error: { code: 'ASSESSMENT_NOT_FOUND', message: 'The assessment was not found in your accessible scope.' } }); return; }
  const csvCell = (v: unknown) => {
    const s = String(v ?? '');
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const maxMarks = Number(assessment.maxMarks);
  const lines = [
    ['PIN', 'Full Name', 'Marks', 'Max Marks', 'Status'].join(','),
    ...assessment.entries.map((entry) => [
      csvCell(entry.student.pin),
      csvCell(entry.student.fullName),
      csvCell(Number(entry.marks)),
      csvCell(maxMarks),
      csvCell(assessment.status),
    ].join(',')),
  ];
  response.setHeader('Content-Type', 'text/csv; charset=utf-8');
  response.setHeader('Content-Disposition', `attachment; filename="marks-${assessment.id}.csv"`);
  response.status(200).send(lines.join('\r\n'));
});
router.post('/teaching-assignments/:assignmentId/assessments', validateBody(createSchema), async (request, response) => {
  const assessment = await service.createAssessment({
    ...scope(request), teachingAssignmentId: request.params.assignmentId!, ...request.body,
  });
  if (!assessment) { response.status(404).json({ error: { code: 'TEACHING_ASSIGNMENT_NOT_FOUND', message: 'The teaching assignment was not found in your accessible scope.' } }); return; }
  response.status(201).json({ assessment });
});
router.put('/assessments/:assessmentId/marks', validateBody(marksSchema), async (request, response) => {
  const result = await service.saveMarks({ ...scope(request), assessmentId: request.params.assessmentId!, entries: request.body.entries, ...(request.body.clientRequestId ? { clientRequestId: request.body.clientRequestId } : {}) });
  if (result.kind === 'NOT_FOUND') { response.status(404).json({ error: { code: 'ASSESSMENT_NOT_FOUND', message: 'The assessment was not found in your accessible scope.' } }); return; }
  const errors: Record<string, { status: number; code: string; message: string }> = {
    LOCKED: { status: 409, code: 'ASSESSMENT_FINALIZED', message: 'Finalized assessments cannot be edited.' },
    IDEMPOTENCY_CONFLICT: { status: 409, code: 'MARKS_IDEMPOTENCY_CONFLICT', message: 'This request key was already used for a different marks submission.' },
    CONCURRENT_CONFLICT: { status: 409, code: 'MARKS_CONCURRENT_CONFLICT', message: 'Marks changed during this submission. Reload the assessment and review the latest values before submitting again.' },
    DUPLICATE_STUDENTS: { status: 400, code: 'DUPLICATE_MARK_STUDENTS', message: 'A student can appear only once in a marks submission.' },
    INVALID_MARKS: { status: 400, code: 'MARKS_OUT_OF_RANGE', message: 'Marks must be between zero and the assessment maximum.' },
    INVALID_REASON: { status: 400, code: 'INVALID_CORRECTION_REASON', message: 'A correction reason must contain at least three characters.' },
    STUDENT_OUTSIDE_SECTION: { status: 400, code: 'STUDENT_OUTSIDE_SECTION', message: 'Every student must be enrolled in the assigned section.' },
  };
  if (result.kind === 'REPLAYED') {
    response.status(200).json({ saved: request.body.entries.length, replayed: true });
    return;
  }
  if (result.kind !== 'OK') { const error = errors[result.kind]!; response.status(error.status).json({ error: { code: error.code, message: error.message } }); return; }
  response.status(200).json({ saved: request.body.entries.length });
});
router.post('/assessments/:assessmentId/finalize', requireRoles('ADMIN', 'HOD'), async (request, response) => {
  const result = await service.finalizeAssessment({
    collegeId: request.auth!.collegeId, role: request.auth!.role, branchIds: request.auth!.branchIds,
    assessmentId: request.params.assessmentId!, userId: request.auth!.id,
  });
  if (result.kind === 'NOT_FOUND') { response.status(404).json({ error: { code: 'ASSESSMENT_NOT_FOUND', message: 'The assessment was not found in your accessible scope.' } }); return; }
  if (result.kind === 'LOCKED') { response.status(409).json({ error: { code: 'ASSESSMENT_FINALIZED', message: 'This assessment has already been finalized.' } }); return; }
  if (result.kind === 'INCOMPLETE') { response.status(409).json({ error: { code: 'MARKS_INCOMPLETE', message: 'Enter marks for every enrolled student before finalizing.' } }); return; }
  response.status(200).json({ assessment: result.assessment });
});
export { router as marksRouter };
