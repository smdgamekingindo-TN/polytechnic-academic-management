import { Router } from 'express';
import { z } from 'zod';
import { createStudent, getStudent, listStudents, updateStudent } from '../students/service.js';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';

const router = Router();
const createStudentSchema = z.object({
  pin: z.string().trim().min(1).max(40),
  fullName: z.string().trim().min(2).max(160),
  academicYearId: z.string().uuid(),
  sectionId: z.string().uuid(),
});
const updateStudentSchema = z.object({
  pin: z.string().trim().min(1).max(40).optional(),
  fullName: z.string().trim().min(2).max(160).optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field must be provided.');

function isPrismaCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

router.use(authenticate);

router.get('/students', async (request, response) => {
  const branchId = typeof request.query.branchId === 'string' ? request.query.branchId : undefined;
  const students = await listStudents({
    collegeId: request.auth!.collegeId, role: request.auth!.role, branchIds: request.auth!.branchIds,
    ...(branchId ? { branchId } : {}),
    ...(typeof request.query.academicYearId === 'string' ? { academicYearId: request.query.academicYearId } : {}),
    ...(typeof request.query.sectionId === 'string' ? { sectionId: request.query.sectionId } : {}),
    ...(typeof request.query.search === 'string' ? { search: request.query.search.trim().slice(0, 80) } : {}),
    teacherId: request.auth!.teacherId,
  });
  if (request.auth!.role !== 'ADMIN' && branchId && !request.auth!.branchIds.includes(branchId)) {
    response.status(403).json({ error: { code: 'FORBIDDEN', message: 'You do not have access to this branch.' } });
    return;
  }
  response.status(200).json({ students });
});

router.get('/students/:studentId', async (request, response) => {
  const student = await getStudent({
    collegeId: request.auth!.collegeId, studentId: request.params.studentId!,
    role: request.auth!.role, branchIds: request.auth!.branchIds, teacherId: request.auth!.teacherId,
  });
  if (!student) {
    response.status(404).json({ error: { code: 'STUDENT_NOT_FOUND', message: 'The student was not found in your accessible scope.' } });
    return;
  }
  response.status(200).json({ student });
});

router.post('/students', requireRoles('ADMIN', 'HOD'), validateBody(createStudentSchema), async (request, response) => {
  try {
    const student = await createStudent({
      ...request.body, collegeId: request.auth!.collegeId, role: request.auth!.role as 'ADMIN' | 'HOD',
      branchIds: request.auth!.branchIds,
    });
    if (!student) {
      response.status(404).json({ error: { code: 'SECTION_NOT_FOUND', message: 'The section or academic year was not found in your accessible college/branch scope.' } });
      return;
    }
    response.status(201).json({ student });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'STUDENT_PIN_ALREADY_EXISTS', message: 'That PIN is already registered in this college.' } });
      return;
    }
    throw error;
  }
});

router.patch('/students/:studentId', requireRoles('ADMIN', 'HOD'), validateBody(updateStudentSchema), async (request, response) => {
  try {
    const student = await updateStudent({
      ...request.body, collegeId: request.auth!.collegeId, studentId: request.params.studentId!,
      role: request.auth!.role as 'ADMIN' | 'HOD', branchIds: request.auth!.branchIds,
    });
    if (!student) {
      response.status(404).json({ error: { code: 'STUDENT_NOT_FOUND', message: 'The student was not found in your accessible scope.' } });
      return;
    }
    response.status(200).json({ student });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'STUDENT_PIN_ALREADY_EXISTS', message: 'That PIN is already registered in this college.' } });
      return;
    }
    throw error;
  }
});

export { router as studentRouter };
