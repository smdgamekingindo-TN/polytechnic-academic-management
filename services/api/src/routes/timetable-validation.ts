import { Router, type Request } from 'express';
import { authenticate } from '../middleware/authentication.js';
import * as service from '../timetable-validation/service.js';

const router = Router();
const scope = (request: Request) => ({
  collegeId: request.auth!.collegeId,
  role: request.auth!.role,
  branchIds: request.auth!.branchIds,
  teacherId: request.auth!.teacherId,
  userId: request.auth!.id,
});

router.use(authenticate);

router.get('/timetables/:timetableId/validation', async (request, response) => {
  const result = await service.validateTimetable(scope(request), request.params.timetableId!);
  if (result.kind === 'NOT_FOUND') {
    response.status(404).json({ error: { code: 'TIMETABLE_NOT_FOUND', message: 'The timetable was not found in your accessible scope.' } });
    return;
  }
  response.status(200).json({ validation: result.validation });
});

export { router as timetableValidationRouter };
