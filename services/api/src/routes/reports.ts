import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authentication.js';
import { RequestValidationError } from '../middleware/validation.js';
import { getSectionAttendanceSummary } from '../reports/service.js';

const router = Router();
const querySchema = z.object({
  sectionId: z.string().uuid(),
  threshold: z.coerce.number().min(0).max(100).default(75),
});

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

  const report = await getSectionAttendanceSummary({
    collegeId: request.auth!.collegeId,
    role: request.auth!.role,
    branchIds: request.auth!.branchIds,
    teacherId: request.auth!.teacherId,
    sectionId: parsed.data.sectionId,
    threshold: parsed.data.threshold,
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

export { router as reportsRouter };
