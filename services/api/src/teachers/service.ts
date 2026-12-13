import { prisma } from '../db/prisma.js';

const teacherSelect = (branchIds?: string[]) => ({
  id: true, collegeId: true, teacherCode: true, fullName: true, createdAt: true, updatedAt: true,
  assignments: {
    ...(branchIds ? { where: { section: { branchId: { in: branchIds } } } } : {}),
    select: {
      id: true, subjectId: true, sectionId: true, createdAt: true,
      subject: { select: { id: true, code: true, name: true, type: true } },
      section: {
        select: {
          id: true, name: true, yearOfStudy: true,
          branch: { select: { id: true, name: true, code: true } },
          semester: { select: { id: true, number: true, name: true } },
        },
      },
    },
  },
} as const);

export async function listTeachers(input: {
  collegeId: string; role: 'ADMIN' | 'HOD' | 'TEACHER'; branchIds: string[]; teacherId?: string | null; search?: string;
}) {
  if (input.role === 'TEACHER' && !input.teacherId) return [];
  const scope = input.role === 'ADMIN'
    ? {}
    : input.role === 'TEACHER'
      ? { id: input.teacherId! }
      : { assignments: { some: { section: { branchId: { in: input.branchIds } } } } };

  return prisma.teacher.findMany({
    where: {
      collegeId: input.collegeId,
      ...scope,
      ...(input.search ? { OR: [
        { teacherCode: { contains: input.search, mode: 'insensitive' } },
        { fullName: { contains: input.search, mode: 'insensitive' } },
      ] } : {}),
    },
    orderBy: [{ fullName: 'asc' }, { teacherCode: 'asc' }],
    select: teacherSelect(input.role === 'HOD' ? input.branchIds : undefined),
  });
}

export async function getTeacher(input: {
  collegeId: string; teacherId: string; role: 'ADMIN' | 'HOD' | 'TEACHER'; branchIds: string[]; currentTeacherId?: string | null;
}) {
  if (input.role === 'TEACHER' && input.currentTeacherId !== input.teacherId) return null;
  return prisma.teacher.findFirst({
    where: {
      id: input.teacherId,
      collegeId: input.collegeId,
      ...(input.role === 'HOD' ? { assignments: { some: { section: { branchId: { in: input.branchIds } } } } } : {}),
    },
    select: teacherSelect(input.role === 'HOD' ? input.branchIds : undefined),
  });
}

export async function createTeacher(input: { collegeId: string; teacherCode: string; fullName: string }) {
  return prisma.teacher.create({
    data: { collegeId: input.collegeId, teacherCode: input.teacherCode, fullName: input.fullName },
    select: teacherSelect(),
  });
}

export async function updateTeacher(input: {
  collegeId: string; teacherId: string; teacherCode?: string; fullName?: string;
}) {
  const result = await prisma.teacher.updateMany({
    where: { id: input.teacherId, collegeId: input.collegeId },
    data: {
      ...(input.teacherCode !== undefined ? { teacherCode: input.teacherCode } : {}),
      ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
    },
  });
  if (result.count !== 1) return null;
  return prisma.teacher.findFirst({ where: { id: input.teacherId, collegeId: input.collegeId }, select: teacherSelect() });
}

export async function deleteTeacher(collegeId: string, teacherId: string) {
  const result = await prisma.teacher.deleteMany({ where: { id: teacherId, collegeId } });
  return result.count === 1;
}
