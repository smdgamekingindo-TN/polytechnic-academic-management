import { Router, type Request } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';
import * as service from '../timetable-entries/service.js';

const router = Router();
const entrySchema = z.object({
  dayOfWeek: z.number().int().min(1).max(7),
  periodSlotId: z.string().uuid(),
  teachingAssignmentId: z.string().uuid(),
  roomId: z.string().uuid().nullable().optional(),
  sessionType: z.enum(['THEORY', 'PRACTICAL']),
});
const scope = (request: Request) => ({
  collegeId: request.auth!.collegeId,
  role: request.auth!.role,
  branchIds: request.auth!.branchIds,
  teacherId: request.auth!.teacherId,
  userId: request.auth!.id,
});

function respondFailure(response: import('express').Response, kind: string) {
  const errors: Record<string, { status: number; code: string; message: string }> = {
    NOT_FOUND: { status: 404, code: 'TIMETABLE_OR_ENTRY_NOT_FOUND', message: 'The draft timetable or entry was not found in your accessible scope.' },
    LOCKED: { status: 409, code: 'TIMETABLE_NOT_EDITABLE', message: 'Only draft timetables can be edited.' },
    INVALID_ASSIGNMENT: { status: 400, code: 'INVALID_TEACHING_ASSIGNMENT', message: 'The teaching assignment must belong to this section and accessible college.' },
    INVALID_SLOT: { status: 400, code: 'INVALID_PERIOD_SLOT', message: 'The period slot must be a configured lesson period in this college, not a break.' },
    NON_WORKING_DAY: { status: 400, code: 'NON_WORKING_DAY', message: 'The selected weekday is not configured as a working day.' },
    INVALID_ROOM: { status: 400, code: 'INVALID_ROOM', message: 'The room must be active, available to this branch, and match the session type.' },
    ROOM_CAPACITY: { status: 409, code: 'ROOM_CAPACITY_EXCEEDED', message: 'The selected room capacity is below the section enrollment count.' },
    REQUIRED_LAB_MISMATCH: { status: 400, code: 'REQUIRED_LAB_MISMATCH', message: 'The selected laboratory does not match the preferred required lab for this assignment.' },
    SECTION_UNAVAILABLE: { status: 409, code: 'SECTION_UNAVAILABLE', message: 'The section is unavailable during this time.' },
    TEACHER_UNAVAILABLE: { status: 409, code: 'TEACHER_UNAVAILABLE', message: 'The assigned teacher is unavailable during this time.' },
    ROOM_UNAVAILABLE: { status: 409, code: 'ROOM_UNAVAILABLE', message: 'The selected room is unavailable during this time.' },
    SECTION_CONFLICT: { status: 409, code: 'SECTION_TIMETABLE_CONFLICT', message: 'Another entry already overlaps this section time.' },
    TEACHER_CONFLICT: { status: 409, code: 'TEACHER_TIMETABLE_CONFLICT', message: 'The teacher is already assigned to an overlapping published or draft session.' },
    ROOM_CONFLICT: { status: 409, code: 'ROOM_TIMETABLE_CONFLICT', message: 'The room is already occupied by an overlapping published or draft session.' },
  };
  const error = errors[kind] ?? { status: 500, code: 'TIMETABLE_ENTRY_ERROR', message: 'The timetable entry could not be saved.' };
  response.status(error.status).json({ error: { code: error.code, message: error.message } });
}

router.use(authenticate);

router.post('/timetables/:timetableId/entries', requireRoles('ADMIN', 'HOD'), validateBody(entrySchema), async (request, response) => {
  const result = await service.createEntry(scope(request), request.params.timetableId!, request.body);
  if (result.kind !== 'OK') { respondFailure(response, result.kind); return; }
  response.status(201).json({ entry: result.entry });
});

router.patch('/timetables/:timetableId/entries/:entryId', requireRoles('ADMIN', 'HOD'), validateBody(entrySchema), async (request, response) => {
  const result = await service.updateEntry(scope(request), request.params.timetableId!, request.params.entryId!, request.body);
  if (result.kind !== 'OK') { respondFailure(response, result.kind); return; }
  response.status(200).json({ entry: result.entry });
});

router.delete('/timetables/:timetableId/entries/:entryId', requireRoles('ADMIN', 'HOD'), async (request, response) => {
  if (!await service.deleteEntry(scope(request), request.params.timetableId!, request.params.entryId!)) {
    response.status(404).json({ error: { code: 'DRAFT_ENTRY_NOT_FOUND', message: 'The entry was not found or its timetable is no longer editable.' } });
    return;
  }
  response.status(204).end();
});

export { router as timetableEntryRouter };
