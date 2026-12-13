import { prisma } from '../db/prisma.js';

const academicYearSelect = {
  id: true, collegeId: true, name: true, startsOn: true, endsOn: true, createdAt: true, updatedAt: true,
} as const;
const semesterSelect = {
  id: true, academicYearId: true, number: true, name: true, startsOn: true, endsOn: true, createdAt: true,
} as const;
const sectionSelect = {
  id: true, branchId: true, semesterId: true, yearOfStudy: true, name: true, createdAt: true, updatedAt: true,
} as const;

export async function listAcademicYears(collegeId: string) {
  return prisma.academicYear.findMany({
    where: { collegeId }, orderBy: [{ startsOn: 'desc' }, { name: 'asc' }], select: academicYearSelect,
  });
}

export async function getAcademicYear(collegeId: string, academicYearId: string) {
  return prisma.academicYear.findFirst({ where: { id: academicYearId, collegeId }, select: academicYearSelect });
}

export async function createAcademicYear(input: {
  collegeId: string; name: string; startsOn: string; endsOn: string;
}) {
  return prisma.academicYear.create({
    data: { collegeId: input.collegeId, name: input.name, startsOn: new Date(input.startsOn), endsOn: new Date(input.endsOn) },
    select: academicYearSelect,
  });
}

export async function updateAcademicYear(input: {
  collegeId: string; academicYearId: string; name?: string; startsOn?: string; endsOn?: string;
}) {
  const result = await prisma.academicYear.updateMany({
    where: { id: input.academicYearId, collegeId: input.collegeId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.startsOn !== undefined ? { startsOn: new Date(input.startsOn) } : {}),
      ...(input.endsOn !== undefined ? { endsOn: new Date(input.endsOn) } : {}),
    },
  });
  if (result.count !== 1) return null;
  return getAcademicYear(input.collegeId, input.academicYearId);
}

export async function deleteAcademicYear(collegeId: string, academicYearId: string) {
  const result = await prisma.academicYear.deleteMany({ where: { id: academicYearId, collegeId } });
  return result.count === 1;
}

export async function getSemester(collegeId: string, semesterId: string) {
  return prisma.semester.findFirst({
    where: { id: semesterId, academicYear: { collegeId } }, select: semesterSelect,
  });
}

export async function listSemesters(collegeId: string, academicYearId: string) {
  return prisma.semester.findMany({
    where: { academicYearId, academicYear: { collegeId } },
    orderBy: { number: 'asc' }, select: semesterSelect,
  });
}

export async function createSemester(input: {
  collegeId: string; academicYearId: string; number: number; name?: string; startsOn?: string; endsOn?: string;
}) {
  const year = await getAcademicYear(input.collegeId, input.academicYearId);
  if (!year) return null;
  return prisma.semester.create({
    data: {
      academicYearId: input.academicYearId, number: input.number,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.startsOn !== undefined ? { startsOn: new Date(input.startsOn) } : {}),
      ...(input.endsOn !== undefined ? { endsOn: new Date(input.endsOn) } : {}),
    },
    select: semesterSelect,
  });
}

export async function updateSemester(input: {
  collegeId: string; semesterId: string; number?: number; name?: string | null; startsOn?: string | null; endsOn?: string | null;
}) {
  const result = await prisma.semester.updateMany({
    where: { id: input.semesterId, academicYear: { collegeId: input.collegeId } },
    data: {
      ...(input.number !== undefined ? { number: input.number } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.startsOn !== undefined ? { startsOn: input.startsOn === null ? null : new Date(input.startsOn) } : {}),
      ...(input.endsOn !== undefined ? { endsOn: input.endsOn === null ? null : new Date(input.endsOn) } : {}),
    },
  });
  if (result.count !== 1) return null;
  return prisma.semester.findFirst({
    where: { id: input.semesterId, academicYear: { collegeId: input.collegeId } }, select: semesterSelect,
  });
}

export async function deleteSemester(collegeId: string, semesterId: string) {
  const result = await prisma.semester.deleteMany({
    where: { id: semesterId, academicYear: { collegeId } },
  });
  return result.count === 1;
}

export async function listSections(input: { collegeId: string; branchId: string; branchIds: string[]; role: 'ADMIN' | 'HOD' | 'TEACHER' }) {
  return prisma.section.findMany({
    where: {
      branchId: input.branchId,
      branch: { collegeId: input.collegeId },
      ...(input.role === 'ADMIN' ? {} : { branchId: { in: input.branchIds } }),
    },
    orderBy: [{ yearOfStudy: 'asc' }, { name: 'asc' }],
    select: sectionSelect,
  });
}

export async function createSection(input: {
  collegeId: string; branchId: string; semesterId: string; yearOfStudy: number; name: string;
}) {
  const [branch, semester] = await Promise.all([
    prisma.branch.findFirst({ where: { id: input.branchId, collegeId: input.collegeId }, select: { id: true } }),
    prisma.semester.findFirst({ where: { id: input.semesterId, academicYear: { collegeId: input.collegeId } }, select: { id: true } }),
  ]);
  if (!branch || !semester) return null;
  return prisma.section.create({
    data: { branchId: input.branchId, semesterId: input.semesterId, yearOfStudy: input.yearOfStudy, name: input.name },
    select: sectionSelect,
  });
}

export async function updateSection(input: {
  collegeId: string; sectionId: string; yearOfStudy?: number; name?: string;
}) {
  const result = await prisma.section.updateMany({
    where: { id: input.sectionId, branch: { collegeId: input.collegeId } },
    data: {
      ...(input.yearOfStudy !== undefined ? { yearOfStudy: input.yearOfStudy } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
    },
  });
  if (result.count !== 1) return null;
  return prisma.section.findFirst({
    where: { id: input.sectionId, branch: { collegeId: input.collegeId } }, select: sectionSelect,
  });
}

export async function deleteSection(collegeId: string, sectionId: string) {
  const result = await prisma.section.deleteMany({ where: { id: sectionId, branch: { collegeId } } });
  return result.count === 1;
}
