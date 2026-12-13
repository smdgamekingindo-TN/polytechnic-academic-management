import { Router } from 'express';
import { z } from 'zod';
import { createStudent } from '../students/service.js';
import { createTeacher } from '../teachers/service.js';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';

const router = Router();
const studentImportSchema = z.object({
  academicYearId: z.string().uuid(),
  sectionId: z.string().uuid(),
  students: z.array(z.object({
    pin: z.string().trim().min(1).max(40),
    fullName: z.string().trim().min(2).max(160),
  })).min(1).max(500),
});
const teacherImportSchema = z.object({
  teachers: z.array(z.object({
    teacherCode: z.string().trim().min(1).max(40),
    fullName: z.string().trim().min(2).max(160),
  })).min(1).max(500),
});
function isPrismaCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

router.use(authenticate);

router.post('/imports/students', requireRoles('ADMIN', 'HOD'), validateBody(studentImportSchema), async (request, response) => {
  const results: Array<{ row: number; status: 'imported' | 'rejected'; message: string }> = [];
  const seen = new Set<string>();
  let imported = 0;
  for (const [index, student] of request.body.students.entries()) {
    const key = student.pin.toLocaleLowerCase();
    if (seen.has(key)) {
      results.push({ row: index + 2, status: 'rejected', message: 'Duplicate PIN in this file.' });
      continue;
    }
    seen.add(key);
    try {
      const created = await createStudent({
        ...student,
        academicYearId: request.body.academicYearId,
        sectionId: request.body.sectionId,
        collegeId: request.auth!.collegeId,
        role: request.auth!.role as 'ADMIN' | 'HOD',
        branchIds: request.auth!.branchIds,
      });
      if (!created) {
        results.push({ row: index + 2, status: 'rejected', message: 'Section does not belong to the selected academic year or accessible college.' });
      } else {
        imported += 1;
        results.push({ row: index + 2, status: 'imported', message: 'Student created.' });
      }
    } catch (error) {
      if (isPrismaCode(error, 'P2002')) {
        results.push({ row: index + 2, status: 'rejected', message: 'PIN already exists in this college.' });
      } else {
        throw error;
      }
    }
  }
  response.status(200).json({ imported, rejected: results.length - imported, results });
});

router.post('/imports/teachers', requireRoles('ADMIN'), validateBody(teacherImportSchema), async (request, response) => {
  const results: Array<{ row: number; status: 'imported' | 'rejected'; message: string }> = [];
  const seen = new Set<string>();
  let imported = 0;
  for (const [index, teacher] of request.body.teachers.entries()) {
    const key = teacher.teacherCode.toLocaleLowerCase();
    if (seen.has(key)) {
      results.push({ row: index + 2, status: 'rejected', message: 'Duplicate teacher code in this file.' });
      continue;
    }
    seen.add(key);
    try {
      await createTeacher({ ...teacher, collegeId: request.auth!.collegeId });
      imported += 1;
      results.push({ row: index + 2, status: 'imported', message: 'Teacher created.' });
    } catch (error) {
      if (isPrismaCode(error, 'P2002')) {
        results.push({ row: index + 2, status: 'rejected', message: 'Teacher code already exists in this college.' });
      } else {
        throw error;
      }
    }
  }
  response.status(200).json({ imported, rejected: results.length - imported, results });
});

export { router as importRouter };
