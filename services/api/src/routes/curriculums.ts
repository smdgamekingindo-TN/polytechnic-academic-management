import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';
import { createCurriculum, listCurriculums } from '../curriculums/service.js';

const router = Router();
const createSchema = z.object({
  code: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9_-]+$/),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional(),
  admissionBatches: z.array(z.number().int().min(2000).max(2100)).min(1).max(10).refine((years) => new Set(years).size === years.length, 'Admission batches must be unique.'),
  branchIds: z.array(z.string().uuid()).min(1).max(50).refine((ids) => new Set(ids).size === ids.length, 'Branches must be unique.'),
});
const isPrismaCode = (error: unknown, code: string) => typeof error === 'object' && error !== null && 'code' in error && error.code === code;

router.use(authenticate);

router.get('/curriculums', async (request, response) => {
  const curriculums = await listCurriculums({
    collegeId: request.auth!.collegeId, branchIds: request.auth!.branchIds, role: request.auth!.role,
  });
  response.status(200).json({ curriculums });
});

router.post('/curriculums', requireRoles('ADMIN'), validateBody(createSchema), async (request, response) => {
  try {
    const result = await createCurriculum({ ...request.body, collegeId: request.auth!.collegeId });
    if (result.kind === 'BRANCH_NOT_FOUND') {
      response.status(404).json({ error: { code: 'BRANCH_NOT_FOUND', message: 'One or more branches were not found in this college.' } });
      return;
    }
    response.status(201).json({ curriculum: result.curriculum });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'CURRICULUM_OR_BATCH_ALREADY_ASSIGNED', message: 'The curriculum code already exists or an admission batch is already assigned to another curriculum.' } });
      return;
    }
    throw error;
  }
});

export { router as curriculumRouter };
