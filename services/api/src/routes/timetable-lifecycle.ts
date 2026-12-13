import { Router, type Request } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';
import * as service from '../timetable-lifecycle/service.js';

const router = Router();
const transitionSchema = z.object({ action: z.enum(['GENERATE', 'PUBLISH', 'ARCHIVE']) });
const scope = (request: Request) => ({
  collegeId: request.auth!.collegeId, role: request.auth!.role, branchIds: request.auth!.branchIds,
  teacherId: request.auth!.teacherId, userId: request.auth!.id,
});
router.use(authenticate);
router.post('/timetables/:timetableId/transitions', requireRoles('ADMIN', 'HOD'), validateBody(transitionSchema), async (request, response) => {
  const result = await service.transitionTimetable(scope(request), request.params.timetableId!, request.body.action);
  if (result.kind === 'OK') { response.status(200).json({ timetable: result.timetable }); return; }
  if (result.kind === 'NOT_FOUND') {
    response.status(404).json({ error: { code: 'TIMETABLE_NOT_FOUND', message: 'The timetable was not found in your accessible scope.' } }); return;
  }
  if (result.kind === 'NOT_GENERATED') {
    response.status(409).json({ error: { code: 'TIMETABLE_NOT_GENERATED', message: 'Run timetable generation successfully before changing its lifecycle status.' } }); return;
  }
  if (result.kind === 'VALIDATION_FAILED') {
    response.status(409).json({ error: { code: 'TIMETABLE_VALIDATION_FAILED', message: 'The timetable must pass all weekly requirement checks before this transition.', validation: result.validation } }); return;
  }
  response.status(409).json({ error: { code: 'INVALID_TIMETABLE_TRANSITION', message: `Cannot perform ${request.body.action} while timetable status is ${result.currentStatus}; expected ${result.expectedStatus}.` } });
});
export { router as timetableLifecycleRouter };
