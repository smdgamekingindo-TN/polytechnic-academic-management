import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';
import * as service from '../timetable-requirements/service.js';

const router = Router();
const schema = z.object({
  theoryPeriodsPerWeek: z.number().int().min(0).max(60),
  practicalPeriodsPerWeek: z.number().int().min(0).max(60),
  practicalSessionLength: z.number().int().positive().max(12),
  requiredLabId: z.string().uuid().nullable().optional(),
});
const scope = (request: Parameters<typeof authenticate>[0] extends never ? never : any) => ({
  collegeId: request.auth!.collegeId,
  role: request.auth!.role,
  branchIds: request.auth!.branchIds,
  teacherId: request.auth!.teacherId,
});

router.use(authenticate);

router.get('/teaching-assignments/:assignmentId/timetable-requirement', async (request, response) => {
  const result = await service.getRequirement(scope(request), request.params.assignmentId!);
  if (result.kind === 'NOT_FOUND') {
    response.status(404).json({ error: { code: 'TEACHING_ASSIGNMENT_NOT_FOUND', message: 'The teaching assignment was not found in your accessible scope.' } });
    return;
  }
  response.status(200).json({ requirement: result.requirement });
});

router.put('/teaching-assignments/:assignmentId/timetable-requirement', validateBody(schema), async (request, response) => {
  const result = await service.saveRequirement({ ...scope(request), assignmentId: request.params.assignmentId!, ...request.body });
  if (result.kind === 'NOT_FOUND') {
    response.status(404).json({ error: { code: 'TEACHING_ASSIGNMENT_NOT_FOUND', message: 'The teaching assignment was not found in your accessible scope.' } });
    return;
  }
  if (result.kind === 'LAB_NOT_FOUND') {
    response.status(404).json({ error: { code: 'REQUIRED_LAB_NOT_FOUND', message: 'The selected active laboratory was not found in this college and section branch.' } });
    return;
  }
  response.status(200).json({ requirement: result.requirement });
});

router.delete('/teaching-assignments/:assignmentId/timetable-requirement', requireRoles('ADMIN', 'HOD'), async (request, response) => {
  const result = await service.deleteRequirement(scope(request), request.params.assignmentId!);
  if (result.kind === 'NOT_FOUND') {
    response.status(404).json({ error: { code: 'TEACHING_ASSIGNMENT_NOT_FOUND', message: 'The teaching assignment was not found in your accessible scope.' } });
    return;
  }
  if (!result.deleted) {
    response.status(404).json({ error: { code: 'TIMETABLE_REQUIREMENT_NOT_FOUND', message: 'No timetable requirement exists for this assignment.' } });
    return;
  }
  response.status(204).end();
});

export { router as timetableRequirementRouter };
