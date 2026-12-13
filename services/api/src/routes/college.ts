import { Router } from 'express';
import { z } from 'zod';
import {
  createBranch,
  deleteBranch,
  getBranch,
  getCollege,
  listBranches,
  updateBranch,
  updateCollege,
} from '../college/service.js';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';

const router = Router();

const updateCollegeSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  code: z.string().trim().min(2).max(32).nullable().optional(),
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

export { router as collegeRouter };
