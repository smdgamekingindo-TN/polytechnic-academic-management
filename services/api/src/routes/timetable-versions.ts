import { Router, type Request } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';
import * as service from '../timetable-versions/service.js';

const router = Router();
const createSchema = z.object({ name: z.string().trim().min(1).max(120).optional() });
const renameSchema = z.object({ name: z.string().trim().min(1).max(120).nullable() });
const scope = (request: Request) => ({
  collegeId: request.auth!.collegeId,
  role: request.auth!.role,
  branchIds: request.auth!.branchIds,
  teacherId: request.auth!.teacherId,
  userId: request.auth!.id,
});

router.use(authenticate);

router.get('/sections/:sectionId/timetables', async (request, response) => {
  const result = await service.listTimetables(scope(request), request.params.sectionId!);
  if (result.kind === 'NOT_FOUND') {
    response.status(404).json({ error: { code: 'SECTION_NOT_FOUND', message: 'The section was not found in your accessible scope.' } });
    return;
  }
  response.status(200).json({ timetables: result.timetables });
});

router.post('/sections/:sectionId/timetables', requireRoles('ADMIN', 'HOD'), validateBody(createSchema), async (request, response) => {
  const result = await service.createDraft(scope(request), request.params.sectionId!, request.body.name);
  if (result.kind === 'NOT_FOUND') {
    response.status(404).json({ error: { code: 'SECTION_NOT_FOUND', message: 'The section was not found in your accessible scope.' } });
    return;
  }
  response.status(201).json({ timetable: result.timetable });
});

router.get('/timetables/:timetableId', async (request, response) => {
  const result = await service.getTimetable(scope(request), request.params.timetableId!);
  if (result.kind === 'NOT_FOUND') {
    response.status(404).json({ error: { code: 'TIMETABLE_NOT_FOUND', message: 'The timetable was not found in your accessible scope.' } });
    return;
  }
  response.status(200).json({ timetable: result.timetable });
});

router.patch('/timetables/:timetableId', requireRoles('ADMIN', 'HOD'), validateBody(renameSchema), async (request, response) => {
  const result = await service.renameDraft(scope(request), request.params.timetableId!, request.body.name);
  if (result.kind === 'NOT_FOUND_OR_LOCKED') {
    response.status(404).json({ error: { code: 'DRAFT_TIMETABLE_NOT_FOUND', message: 'The draft timetable was not found in your accessible scope or is no longer editable.' } });
    return;
  }
  response.status(200).json({ timetable: result.timetable });
});

router.delete('/timetables/:timetableId', requireRoles('ADMIN', 'HOD'), async (request, response) => {
  if (!await service.deleteDraft(scope(request), request.params.timetableId!)) {
    response.status(404).json({ error: { code: 'DRAFT_TIMETABLE_NOT_FOUND', message: 'The draft timetable was not found in your accessible scope or is no longer deletable.' } });
    return;
  }
  response.status(204).end();
});

export { router as timetableVersionRouter };
