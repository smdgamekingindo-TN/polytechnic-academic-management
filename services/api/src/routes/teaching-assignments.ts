import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';
import { createTeachingAssignment, deleteTeachingAssignment, getTeachingAssignment, listTeachingAssignments } from '../teaching-assignments/service.js';

const router = Router();
const createSchema = z.object({
  teacherId: z.string().uuid(),
  subjectId: z.string().uuid(),
  sectionId: z.string().uuid(),
});
const isPrismaCode = (error: unknown, code: string) =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === code;

router.use(authenticate);

router.get('/teaching-assignments', async (request, response) => {
  const branchId = typeof request.query.branchId === 'string' ? request.query.branchId : undefined;
  if (request.auth!.role === 'HOD' && branchId && !request.auth!.branchIds.includes(branchId)) {
    response.status(403).json({ error: { code: 'FORBIDDEN', message: 'You do not have access to this branch.' } });
    return;
  }
  const assignments = await listTeachingAssignments({
    collegeId: request.auth!.collegeId, role: request.auth!.role, branchIds: request.auth!.branchIds,
    teacherId: request.auth!.teacherId, ...(branchId ? { branchId } : {}),
    ...(typeof request.query.sectionId === 'string' ? { sectionId: request.query.sectionId } : {}),
    ...(typeof request.query.teacherId === 'string' && request.auth!.role !== 'TEACHER' ? { teacherFilterId: request.query.teacherId } : {}),
    ...(typeof request.query.subjectId === 'string' ? { subjectId: request.query.subjectId } : {}),
  });
  response.status(200).json({ assignments });
});

router.get('/teaching-assignments/:assignmentId', async (request, response) => {
  const assignment = await getTeachingAssignment({
    collegeId: request.auth!.collegeId, assignmentId: request.params.assignmentId!,
    role: request.auth!.role, branchIds: request.auth!.branchIds, teacherId: request.auth!.teacherId,
  });
  if (!assignment) {
    response.status(404).json({ error: { code: 'TEACHING_ASSIGNMENT_NOT_FOUND', message: 'The teaching assignment was not found in your accessible scope.' } });
    return;
  }
  response.status(200).json({ assignment });
});

router.post('/teaching-assignments', requireRoles('ADMIN'), validateBody(createSchema), async (request, response) => {
  try {
    const result = await createTeachingAssignment({ ...request.body, collegeId: request.auth!.collegeId });
    if (result.kind === 'NOT_FOUND') {
      response.status(404).json({ error: { code: 'ASSIGNMENT_RESOURCE_NOT_FOUND', message: 'The teacher, subject or section was not found in this college.' } });
      return;
    }
    if (result.kind === 'BRANCH_MISMATCH') {
      response.status(400).json({ error: { code: 'ASSIGNMENT_BRANCH_MISMATCH', message: 'The subject and section must belong to the same branch.' } });
      return;
    }
    response.status(201).json({ assignment: result.assignment });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'TEACHING_ASSIGNMENT_ALREADY_EXISTS', message: 'This teacher is already assigned to that subject and section.' } });
      return;
    }
    throw error;
  }
});

router.delete('/teaching-assignments/:assignmentId', requireRoles('ADMIN'), async (request, response) => {
  const deleted = await deleteTeachingAssignment(request.auth!.collegeId, request.params.assignmentId!);
  if (!deleted) {
    response.status(404).json({ error: { code: 'TEACHING_ASSIGNMENT_NOT_FOUND', message: 'The teaching assignment was not found in this college.' } });
    return;
  }
  response.status(204).end();
});

export { router as teachingAssignmentRouter };
