import { prisma } from '../db/prisma.js';

const curriculumSelect = {
  id: true, collegeId: true, code: true, name: true, description: true,
  isActive: true, createdAt: true, updatedAt: true,
  batches: { orderBy: { admissionYear: 'asc' as const }, select: { id: true, admissionYear: true } },
  branches: { orderBy: { branch: { name: 'asc' as const } }, select: { branch: { select: { id: true, code: true, name: true } } } },
} as const;

export async function listCurriculums(input: { collegeId: string; branchIds: string[]; role: 'ADMIN' | 'HOD' | 'TEACHER' }) {
  return prisma.curriculum.findMany({
    where: {
      collegeId: input.collegeId,
      ...(input.role === 'ADMIN' ? {} : { branches: { some: { branchId: { in: input.branchIds } } } }),
    },
    orderBy: [{ code: 'asc' }],
    select: curriculumSelect,
  });
}

export async function createCurriculum(input: {
  collegeId: string; code: string; name: string; description?: string;
  admissionBatches: number[]; branchIds: string[];
}) {
  const branches = await prisma.branch.findMany({
    where: { collegeId: input.collegeId, id: { in: input.branchIds } },
    select: { id: true },
  });
  if (branches.length !== input.branchIds.length) return { kind: 'BRANCH_NOT_FOUND' as const };
  return prisma.$transaction(async (tx) => {
    const curriculum = await tx.curriculum.create({
      data: {
        collegeId: input.collegeId, code: input.code, name: input.name,
        ...(input.description !== undefined ? { description: input.description } : {}),
        batches: { create: input.admissionBatches.map((admissionYear) => ({ admissionYear, collegeId: input.collegeId })) },
        branches: { create: input.branchIds.map((branchId) => ({ branchId })) },
      },
      select: curriculumSelect,
    });
    return { kind: 'CREATED' as const, curriculum };
  });
}
