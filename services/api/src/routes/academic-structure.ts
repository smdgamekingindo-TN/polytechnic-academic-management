import { Router } from 'express';
import { z } from 'zod';
import {
  createAcademicYear, createSection, createSemester, deleteAcademicYear, deleteSection, deleteSemester,
  getAcademicYear, getSemester, listAcademicYears, listSections, listSemesters, updateAcademicYear, updateSection, updateSemester,
} from '../academic-structure/service.js';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';

const router = Router();
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a date in YYYY-MM-DD format.');
const validDate = (value: string) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const dateRangeValid = (startsOn: string, endsOn: string) => validDate(startsOn) && validDate(endsOn) && startsOn <= endsOn;

const createAcademicYearSchema = z.object({
  name: z.string().trim().min(1).max(80),
  startsOn: dateSchema,
  endsOn: dateSchema,
}).refine((value) => dateRangeValid(value.startsOn, value.endsOn), 'Academic year dates must be valid and end on or after the start date.');

const updateAcademicYearSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  startsOn: dateSchema.optional(),
  endsOn: dateSchema.optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field must be provided.');

const createSemesterSchema = z.object({
  number: z.number().int().positive(),
  name: z.string().trim().min(1).max(80).optional(),
  startsOn: dateSchema.optional(),
  endsOn: dateSchema.optional(),
}).refine((value) => !value.startsOn || !value.endsOn || dateRangeValid(value.startsOn, value.endsOn), 'Semester dates must be valid and end on or after the start date.');

const updateSemesterSchema = z.object({
  number: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(80).nullable().optional(),
  startsOn: dateSchema.nullable().optional(),
  endsOn: dateSchema.nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field must be provided.');

const createSectionSchema = z.object({
  semesterId: z.string().uuid(),
  yearOfStudy: z.number().int().positive(),
  name: z.string().trim().min(1).max(40),
});
const updateSectionSchema = z.object({
  yearOfStudy: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(40).optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field must be provided.');

function isPrismaCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

router.use(authenticate);

router.get('/academic-years', async (request, response) => {
  response.status(200).json({ academicYears: await listAcademicYears(request.auth!.collegeId) });
});

router.get('/academic-years/:academicYearId', async (request, response) => {
  const academicYear = await getAcademicYear(request.auth!.collegeId, request.params.academicYearId!);
  if (!academicYear) {
    response.status(404).json({ error: { code: 'ACADEMIC_YEAR_NOT_FOUND', message: 'The academic year was not found.' } });
    return;
  }
  response.status(200).json({ academicYear });
});

router.post('/academic-years', requireRoles('ADMIN'), validateBody(createAcademicYearSchema), async (request, response) => {
  try {
    response.status(201).json({ academicYear: await createAcademicYear({ ...request.body, collegeId: request.auth!.collegeId }) });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'ACADEMIC_YEAR_ALREADY_EXISTS', message: 'An academic year with that name already exists.' } });
      return;
    }
    throw error;
  }
});

router.patch('/academic-years/:academicYearId', requireRoles('ADMIN'), validateBody(updateAcademicYearSchema), async (request, response) => {
  const existing = await getAcademicYear(request.auth!.collegeId, request.params.academicYearId!);
  if (!existing) {
    response.status(404).json({ error: { code: 'ACADEMIC_YEAR_NOT_FOUND', message: 'The academic year was not found.' } });
    return;
  }
  const startsOn = request.body.startsOn ?? existing.startsOn.toISOString().slice(0, 10);
  const endsOn = request.body.endsOn ?? existing.endsOn.toISOString().slice(0, 10);
  if (!dateRangeValid(startsOn, endsOn)) {
    response.status(400).json({ error: { code: 'INVALID_DATE_RANGE', message: 'Academic year dates must be valid and end on or after the start date.' } });
    return;
  }
  try {
    const academicYear = await updateAcademicYear({ ...request.body, collegeId: request.auth!.collegeId, academicYearId: request.params.academicYearId! });
    if (!academicYear) {
      response.status(404).json({ error: { code: 'ACADEMIC_YEAR_NOT_FOUND', message: 'The academic year was not found.' } });
      return;
    }
    response.status(200).json({ academicYear });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'ACADEMIC_YEAR_ALREADY_EXISTS', message: 'An academic year with that name already exists.' } });
      return;
    }
    throw error;
  }
});

router.delete('/academic-years/:academicYearId', requireRoles('ADMIN'), async (request, response) => {
  try {
    const deleted = await deleteAcademicYear(request.auth!.collegeId, request.params.academicYearId!);
    if (!deleted) {
      response.status(404).json({ error: { code: 'ACADEMIC_YEAR_NOT_FOUND', message: 'The academic year was not found.' } });
      return;
    }
    response.status(204).end();
  } catch (error) {
    if (isPrismaCode(error, 'P2003') || isPrismaCode(error, 'P2014')) {
      response.status(409).json({ error: { code: 'ACADEMIC_YEAR_IN_USE', message: 'The academic year cannot be deleted while semesters or enrollments depend on it.' } });
      return;
    }
    throw error;
  }
});

router.get('/academic-years/:academicYearId/semesters', async (request, response) => {
  const year = await getAcademicYear(request.auth!.collegeId, request.params.academicYearId!);
  if (!year) {
    response.status(404).json({ error: { code: 'ACADEMIC_YEAR_NOT_FOUND', message: 'The academic year was not found.' } });
    return;
  }
  response.status(200).json({ semesters: await listSemesters(request.auth!.collegeId, request.params.academicYearId!) });
});

router.post('/academic-years/:academicYearId/semesters', requireRoles('ADMIN'), validateBody(createSemesterSchema), async (request, response) => {
  try {
    const semester = await createSemester({ ...request.body, collegeId: request.auth!.collegeId, academicYearId: request.params.academicYearId! });
    if (!semester) {
      response.status(404).json({ error: { code: 'ACADEMIC_YEAR_NOT_FOUND', message: 'The academic year was not found.' } });
      return;
    }
    response.status(201).json({ semester });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'SEMESTER_NUMBER_ALREADY_EXISTS', message: 'That semester number already exists in this academic year.' } });
      return;
    }
    throw error;
  }
});

router.patch('/semesters/:semesterId', requireRoles('ADMIN'), validateBody(updateSemesterSchema), async (request, response) => {
  const existing = await getSemester(request.auth!.collegeId, request.params.semesterId!);
  if (!existing) {
    response.status(404).json({ error: { code: 'SEMESTER_NOT_FOUND', message: 'The semester was not found.' } });
    return;
  }
  const startsOn = request.body.startsOn !== undefined ? request.body.startsOn : existing.startsOn?.toISOString().slice(0, 10) ?? null;
  const endsOn = request.body.endsOn !== undefined ? request.body.endsOn : existing.endsOn?.toISOString().slice(0, 10) ?? null;
  if (startsOn !== null && endsOn !== null && !dateRangeValid(startsOn, endsOn)) {
    response.status(400).json({ error: { code: 'INVALID_DATE_RANGE', message: 'Semester dates must be valid and end on or after the start date.' } });
    return;
  }
  try {
    const semester = await updateSemester({ ...request.body, collegeId: request.auth!.collegeId, semesterId: request.params.semesterId! });
    if (!semester) {
      response.status(404).json({ error: { code: 'SEMESTER_NOT_FOUND', message: 'The semester was not found.' } });
      return;
    }
    response.status(200).json({ semester });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'SEMESTER_NUMBER_ALREADY_EXISTS', message: 'That semester number already exists in this academic year.' } });
      return;
    }
    throw error;
  }
});

router.delete('/semesters/:semesterId', requireRoles('ADMIN'), async (request, response) => {
  try {
    const deleted = await deleteSemester(request.auth!.collegeId, request.params.semesterId!);
    if (!deleted) {
      response.status(404).json({ error: { code: 'SEMESTER_NOT_FOUND', message: 'The semester was not found.' } });
      return;
    }
    response.status(204).end();
  } catch (error) {
    if (isPrismaCode(error, 'P2003') || isPrismaCode(error, 'P2014')) {
      response.status(409).json({ error: { code: 'SEMESTER_IN_USE', message: 'The semester cannot be deleted while sections depend on it.' } });
      return;
    }
    throw error;
  }
});

router.get('/branches/:branchId/sections', async (request, response) => {
  const branchId = request.params.branchId!;
  if (request.auth!.role !== 'ADMIN' && !request.auth!.branchIds.includes(branchId)) {
    response.status(403).json({ error: { code: 'FORBIDDEN', message: 'You do not have access to this branch.' } });
    return;
  }
  response.status(200).json({ sections: await listSections({
    collegeId: request.auth!.collegeId, branchId, role: request.auth!.role, branchIds: request.auth!.branchIds,
  }) });
});

router.post('/branches/:branchId/sections', requireRoles('ADMIN'), validateBody(createSectionSchema), async (request, response) => {
  try {
    const section = await createSection({ ...request.body, collegeId: request.auth!.collegeId, branchId: request.params.branchId! });
    if (!section) {
      response.status(404).json({ error: { code: 'BRANCH_OR_SEMESTER_NOT_FOUND', message: 'The branch or semester was not found in this college.' } });
      return;
    }
    response.status(201).json({ section });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'SECTION_ALREADY_EXISTS', message: 'A section with that name already exists for this branch, semester and year of study.' } });
      return;
    }
    throw error;
  }
});

router.patch('/sections/:sectionId', requireRoles('ADMIN'), validateBody(updateSectionSchema), async (request, response) => {
  try {
    const section = await updateSection({ ...request.body, collegeId: request.auth!.collegeId, sectionId: request.params.sectionId! });
    if (!section) {
      response.status(404).json({ error: { code: 'SECTION_NOT_FOUND', message: 'The section was not found.' } });
      return;
    }
    response.status(200).json({ section });
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      response.status(409).json({ error: { code: 'SECTION_ALREADY_EXISTS', message: 'A section with that name already exists for this branch, semester and year of study.' } });
      return;
    }
    throw error;
  }
});

router.delete('/sections/:sectionId', requireRoles('ADMIN'), async (request, response) => {
  try {
    const deleted = await deleteSection(request.auth!.collegeId, request.params.sectionId!);
    if (!deleted) {
      response.status(404).json({ error: { code: 'SECTION_NOT_FOUND', message: 'The section was not found.' } });
      return;
    }
    response.status(204).end();
  } catch (error) {
    if (isPrismaCode(error, 'P2003') || isPrismaCode(error, 'P2014')) {
      response.status(409).json({ error: { code: 'SECTION_IN_USE', message: 'The section cannot be deleted while enrollments or teaching assignments depend on it.' } });
      return;
    }
    throw error;
  }
});

export { router as academicStructureRouter };
