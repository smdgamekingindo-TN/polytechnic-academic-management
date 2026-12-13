import { Router, type Request } from 'express';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import * as service from '../timetable-generator/service.js';

const router = Router();
const scope = (request: Request) => ({
  collegeId: request.auth!.collegeId,
  role: request.auth!.role,
  branchIds: request.auth!.branchIds,
  teacherId: request.auth!.teacherId,
  userId: request.auth!.id,
});

router.use(authenticate);

router.post('/timetables/:timetableId/generate', requireRoles('ADMIN', 'HOD'), async (request, response) => {
  const result = await service.generateTimetable(scope(request), request.params.timetableId!);
  if (result.kind === 'OK') {
    response.status(200).json({
      timetable: result.timetable,
      entryCount: result.entryCount,
      searchNodes: result.searchNodes,
      validation: result.validation,
    });
    return;
  }

  const errors: Record<string, { status: number; code: string }> = {
    NOT_FOUND: { status: 404, code: 'TIMETABLE_NOT_FOUND' },
    NOT_DRAFT: { status: 409, code: 'TIMETABLE_NOT_DRAFT' },
    MISSING_CONFIGURATION: { status: 409, code: 'TIMETABLE_CONFIGURATION_INCOMPLETE' },
    MISSING_REQUIREMENTS: { status: 409, code: 'WEEKLY_REQUIREMENTS_INCOMPLETE' },
    GENERATION_FAILED: { status: 409, code: result.code ?? 'TIMETABLE_GENERATION_FAILED' },
    VALIDATION_FAILED: { status: 409, code: 'GENERATED_TIMETABLE_INVALID' },
  };
  const error = errors[result.kind]!;
  response.status(error.status).json({
    error: { code: error.code, message: result.message },
    ...('teachingAssignmentIds' in result && result.teachingAssignmentIds ? { teachingAssignmentIds: result.teachingAssignmentIds } : {}),
    ...('validation' in result && result.validation ? { validation: result.validation } : {}),
  });
});

export { router as timetableGenerationRouter };
