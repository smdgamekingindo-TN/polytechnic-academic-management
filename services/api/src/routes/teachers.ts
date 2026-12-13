import { Router } from 'express';
import { z } from 'zod';
import { createTeacher, deleteTeacher, getTeacher, listTeachers, updateTeacher } from '../teachers/service.js';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';

const router = Router();
const createTeacherSchema = z.object({
  teacherCode: z.string().trim().min(1).max(40),
  fullName: z.string().trim().min(2).max(160),
});
const updateTeacherSchema = z.object({
  teacherCode: z.string().trim().min(1).max(40).optional(),
  fullName: z.string().trim().min(2).max(160).optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field must be provided.');

function isPrismaCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

router.use(authenticate);

router.get('/teachers', async (request, response) => {
  const search = typeof request.query.search === 'string' ? request.query.search.trim().slice(0, 80) : undefined;
  const teachers = await listTeachers({
    collegeId: request.auth!.collegeId, role: request.auth!.role, branchIds: request.auth!.branchIds,
    teacherId: request.auth!.teacherId, ...(search ? { search } : {}),
  });
  response.status(200).json({ teachers });
});

router.get('/teachers/:teacherId', async (request, response) => {
  const teacher = await getTeacher({
    collegeId: request.auth!.collegeId, teacherId: request.params.teacherId!,
    role: request.auth!.role, branchIds: request.auth!.branchIds, currentTeacherId: request.auth!.teacherId,
  });
  if (!teacher) {
    response.status(404).json({ error: { code: 'TEACHER_NOT_FOUND', message: 'The teacher was not found in your accessible scope.' } });
    return;
  }
  response.status(200).json({ teacher });
});

router.post('/teachers', requireRoles('ADMIN'), validateBody(createTeacherSchema), async (request, response) => {
  try {
    const teacher = await createTeacher({ ...request.body, collegeId: request.auth!.collegeId });
    response.status(201).json({ teacher });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'TEACHER_CODE_ALREADY_EXISTS', message: 'That teacher code is already registered in this college.' } });
      return;
    }
    throw error;
  }
});

router.patch('/teachers/:teacherId', requireRoles('ADMIN'), validateBody(updateTeacherSchema), async (request, response) => {
  try {
    const teacher = await updateTeacher({ ...request.body, collegeId: request.auth!.collegeId, teacherId: request.params.teacherId! });
    if (!teacher) {
      response.status(404).json({ error: { code: 'TEACHER_NOT_FOUND', message: 'The teacher was not found in this college.' } });
      return;
    }
    response.status(200).json({ teacher });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'TEACHER_CODE_ALREADY_EXISTS', message: 'That teacher code is already registered in this college.' } });
      return;
    }
    throw error;
  }
});

router.delete('/teachers/:teacherId', requireRoles('ADMIN'), async (request, response) => {
  try {
    const deleted = await deleteTeacher(request.auth!.collegeId, request.params.teacherId!);
    if (!deleted) {
      response.status(404).json({ error: { code: 'TEACHER_NOT_FOUND', message: 'The teacher was not found in this college.' } });
      return;
    }
    response.status(204).end();
  } catch (error) {
    if (isPrismaCode(error, 'P2003') || isPrismaCode(error, 'P2014')) {
      response.status(409).json({ error: { code: 'TEACHER_IN_USE', message: 'The teacher cannot be deleted while an account or teaching assignment depends on the profile.' } });
      return;
    }
    throw error;
  }
});

export { router as teacherRouter };
