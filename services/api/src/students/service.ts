import { prisma } from '../db/prisma.js';

const studentSelect = (branchIds?: string[]) => ({
  id: true, collegeId: true, pin: true, fullName: true, createdAt: true, updatedAt: true,
  enrollments: {
    ...(branchIds ? { where: { section: { branchId: { in: branchIds } } } } : {}),
    select: {
      id: true, academicYearId: true, sectionId: true, createdAt: true,
      academicYear: { select: { id: true, name: true } },
      section: {
        select: {
          id: true, name: true, yearOfStudy: true,
          branch: { select: { id: true, name: true, code: true } },
          semester: { select: { id: true, number: true, name: true } },
        },
      },
    },
  },
});

export async function listStudents(input: {
  collegeId: string; role: 'ADMIN' | 'HOD' | 'TEACHER'; branchIds: string[];
  branchId?: string; academicYearId?: string; sectionId?: string; search?: string;
}) {
  const allowedBranchIds = input.role === 'ADMIN'
    ? (input.branchId ? [input.branchId] : undefined)
    : input.branchIds.filter((id) => !input.branchId || id === input.branchId);
  if (input.role !== 'ADMIN' && input.branchId && !input.branchIds.includes(input.branchId)) return [];
  return prisma.student.findMany({
    where: {
      collegeId: input.collegeId,
      ...(input.search ? { OR: [
        { pin: { contains: input.search, mode: 'insensitive' } },
        { fullName: { contains: input.search, mode: 'insensitive' } },
      ] } : {}),
      enrollments: { some: {
        ...(input.academicYearId ? { academicYearId: input.academicYearId } : {}),
        ...(input.sectionId ? { sectionId: input.sectionId } : {}),
        ...(allowedBranchIds ? { section: { branchId: { in: allowedBranchIds } } } : {}),
      } },
    },
    orderBy: [{ fullName: 'asc' }, { pin: 'asc' }],
    select: studentSelect(allowedBranchIds),
  });
}

export async function getStudent(input: {
  collegeId: string; studentId: string; role: 'ADMIN' | 'HOD' | 'TEACHER'; branchIds: string[];
}) {
  return prisma.student.findFirst({
    where: {
      id: input.studentId, collegeId: input.collegeId,
      ...(input.role === 'ADMIN' ? {} : { enrollments: { some: { section: { branchId: { in: input.branchIds } } } } }),
    },
    select: studentSelect(input.role === 'ADMIN' ? undefined : input.branchIds),
  });
}

export async function createStudent(input: {
  collegeId: string; pin: string; fullName: string; academicYearId: string; sectionId: string;
  role: 'ADMIN' | 'HOD'; branchIds: string[];
}) {
  const section = await prisma.section.findFirst({
    where: {
      id: input.sectionId,
      branch: { collegeId: input.collegeId },
      semester: { academicYearId: input.academicYearId },
      ...(input.role === 'ADMIN' ? {} : { branchId: { in: input.branchIds } }),
    },
    select: { id: true },
  });
  if (!section) return null;

  return prisma.$transaction(async (transaction) => {
    const student = await transaction.student.create({
      data: { collegeId: input.collegeId, pin: input.pin, fullName: input.fullName },
      select: { id: true, collegeId: true, pin: true, fullName: true, createdAt: true, updatedAt: true },
    });
    await transaction.enrollment.create({
      data: { studentId: student.id, sectionId: input.sectionId, academicYearId: input.academicYearId },
    });
    return transaction.student.findFirst({ where: { id: student.id, collegeId: input.collegeId }, select: studentSelect(input.role === 'ADMIN' ? undefined : input.branchIds) });
  });
}

export async function updateStudent(input: {
  collegeId: string; studentId: string; pin?: string; fullName?: string;
  role: 'ADMIN' | 'HOD'; branchIds: string[];
}) {
  const result = await prisma.student.updateMany({
    where: {
      id: input.studentId, collegeId: input.collegeId,
      ...(input.role === 'ADMIN' ? {} : { enrollments: { some: { section: { branchId: { in: input.branchIds } } } } }),
    },
    data: {
      ...(input.pin !== undefined ? { pin: input.pin } : {}),
      ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
    },
  });
  if (result.count !== 1) return null;
  return getStudent({ collegeId: input.collegeId, studentId: input.studentId, role: input.role, branchIds: input.branchIds });
}
