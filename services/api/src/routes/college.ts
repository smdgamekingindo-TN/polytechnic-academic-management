import { Router } from 'express';
import { z } from 'zod';
import {
  createBranch,
  createCalendarEvent,
  deleteBranch,
  deleteCalendarEvent,
  getBranch,
  getCollege,
  listBranches,
  listCalendarEvents,
  updateBranch,
  updateCalendarEvent,
  updateCollege,
} from '../college/service.js';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';

const router = Router();

const updateCollegeSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  code: z.string().trim().min(2).max(32).nullable().optional(),
  attendanceThresholdPercent: z.number().min(0).max(100).optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field must be provided.');

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((value) => new Date(`${value}T00:00:00.000Z`));

const createCalendarEventSchema = z.object({
  academicYearId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(2).max(160),
  eventType: z.enum(['HOLIDAY', 'EXAM', 'WORKING_DAY', 'DEADLINE', 'EVENT']).default('EVENT'),
  startsOn: dateSchema,
  endsOn: dateSchema,
  description: z.string().trim().max(500).nullable().optional(),
}).refine((value) => value.endsOn >= value.startsOn, 'End date must be on or after start date.');

const updateCalendarEventSchema = z.object({
  academicYearId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(2).max(160).optional(),
  eventType: z.enum(['HOLIDAY', 'EXAM', 'WORKING_DAY', 'DEADLINE', 'EVENT']).optional(),
  startsOn: dateSchema.optional(),
  endsOn: dateSchema.optional(),
  description: z.string().trim().max(500).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field must be provided.');

const createBranchSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(1).max(24),
});

const updateBranchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  code: z.string().trim().min(1).max(24).optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field must be provided.');

function isPrismaCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

router.use(authenticate);

router.get('/college', async (request, response) => {
  const college = await getCollege(request.auth!.collegeId);
  if (!college) {
    response.status(404).json({ error: { code: 'COLLEGE_NOT_FOUND', message: 'The college was not found.' } });
    return;
  }
  response.status(200).json({ college });
});

router.patch('/college', requireRoles('ADMIN'), validateBody(updateCollegeSchema), async (request, response) => {
  try {
    const college = await updateCollege(request.auth!.collegeId, request.body);
    response.status(200).json({ college });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'COLLEGE_CODE_ALREADY_EXISTS', message: 'That college code is already in use.' } });
      return;
    }
    throw error;
  }
});

router.get('/branches', async (request, response) => {
  const branches = await listBranches({
    collegeId: request.auth!.collegeId,
    role: request.auth!.role,
    branchIds: request.auth!.branchIds,
  });
  response.status(200).json({ branches });
});

router.get('/branches/:branchId', async (request, response) => {
  const branch = await getBranch({
    collegeId: request.auth!.collegeId,
    branchId: request.params.branchId!,
    role: request.auth!.role,
    branchIds: request.auth!.branchIds,
  });
  if (!branch) {
    response.status(404).json({ error: { code: 'BRANCH_NOT_FOUND', message: 'The branch was not found.' } });
    return;
  }
  response.status(200).json({ branch });
});

router.post('/branches', requireRoles('ADMIN'), validateBody(createBranchSchema), async (request, response) => {
  try {
    const branch = await createBranch({ ...request.body, collegeId: request.auth!.collegeId });
    response.status(201).json({ branch });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'BRANCH_CODE_ALREADY_EXISTS', message: 'That branch code is already in use in this college.' } });
      return;
    }
    throw error;
  }
});

router.patch('/branches/:branchId', requireRoles('ADMIN'), validateBody(updateBranchSchema), async (request, response) => {
  try {
    const branch = await updateBranch({
      ...request.body,
      collegeId: request.auth!.collegeId,
      branchId: request.params.branchId!,
    });
    if (!branch) {
      response.status(404).json({ error: { code: 'BRANCH_NOT_FOUND', message: 'The branch was not found.' } });
      return;
    }
    response.status(200).json({ branch });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'BRANCH_CODE_ALREADY_EXISTS', message: 'That branch code is already in use in this college.' } });
      return;
    }
    throw error;
  }
});

router.delete('/branches/:branchId', requireRoles('ADMIN'), async (request, response) => {
  try {
    const deleted = await deleteBranch({
      collegeId: request.auth!.collegeId,
      branchId: request.params.branchId!,
    });
    if (!deleted) {
      response.status(404).json({ error: { code: 'BRANCH_NOT_FOUND', message: 'The branch was not found.' } });
      return;
    }
    response.status(204).end();
  } catch (error) {
    if (isPrismaCode(error, 'P2003') || isPrismaCode(error, 'P2014')) {
      response.status(409).json({ error: { code: 'BRANCH_IN_USE', message: 'The branch cannot be deleted while academic records or user access depend on it.' } });
      return;
    }
    throw error;
  }
});

router.get('/academic-calendar', async (request, response) => {
  const academicYearId = typeof request.query.academicYearId === 'string' ? request.query.academicYearId : undefined;
  const events = await listCalendarEvents({
    collegeId: request.auth!.collegeId,
    ...(academicYearId ? { academicYearId } : {}),
  });
  response.status(200).json({ events });
});

router.post('/academic-calendar', requireRoles('ADMIN', 'HOD'), validateBody(createCalendarEventSchema), async (request, response) => {
  const event = await createCalendarEvent({
    collegeId: request.auth!.collegeId,
    ...request.body,
  });
  if (!event) {
    response.status(404).json({ error: { code: 'ACADEMIC_YEAR_NOT_FOUND', message: 'The selected academic year was not found in this college.' } });
    return;
  }
  response.status(201).json({ event });
});

router.patch('/academic-calendar/:eventId', requireRoles('ADMIN', 'HOD'), validateBody(updateCalendarEventSchema), async (request, response) => {
  const result = await updateCalendarEvent({
    collegeId: request.auth!.collegeId,
    eventId: request.params.eventId!,
    ...request.body,
  });
  if (result.kind === 'NOT_FOUND') {
    response.status(404).json({ error: { code: 'CALENDAR_EVENT_NOT_FOUND', message: 'The calendar event was not found.' } });
    return;
  }
  if (result.kind === 'ACADEMIC_YEAR_NOT_FOUND') {
    response.status(404).json({ error: { code: 'ACADEMIC_YEAR_NOT_FOUND', message: 'The selected academic year was not found in this college.' } });
    return;
  }
  if (result.kind === 'INVALID_RANGE') {
    response.status(400).json({ error: { code: 'INVALID_DATE_RANGE', message: 'End date must be on or after start date.' } });
    return;
  }
  response.status(200).json({ event: result.event });
});

router.delete('/academic-calendar/:eventId', requireRoles('ADMIN', 'HOD'), async (request, response) => {
  const deleted = await deleteCalendarEvent({
    collegeId: request.auth!.collegeId,
    eventId: request.params.eventId!,
  });
  if (!deleted) {
    response.status(404).json({ error: { code: 'CALENDAR_EVENT_NOT_FOUND', message: 'The calendar event was not found.' } });
    return;
  }
  response.status(204).end();
});

export { router as collegeRouter };
