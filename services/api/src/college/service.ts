import { prisma } from '../db/prisma.js';

export async function getCollege(collegeId: string) {
  return prisma.college.findUnique({
    where: { id: collegeId },
    select: { id: true, name: true, code: true, createdAt: true, updatedAt: true },
  });
}

export async function updateCollege(
  collegeId: string,
  input: { name?: string; code?: string | null },
) {
  return prisma.college.update({
    where: { id: collegeId },
    data: input,
    select: { id: true, name: true, code: true, createdAt: true, updatedAt: true },
  });
}

export async function listBranches(input: {
  collegeId: string;
  role: 'ADMIN' | 'HOD' | 'TEACHER';
  branchIds: string[];
}) {
  return prisma.branch.findMany({
    where: {
      collegeId: input.collegeId,
      ...(input.role === 'ADMIN' ? {} : { id: { in: input.branchIds } }),
    },
    orderBy: [{ name: 'asc' }, { code: 'asc' }],
    select: { id: true, collegeId: true, name: true, code: true, createdAt: true, updatedAt: true },
  });
}

export async function getBranch(input: {
  collegeId: string;
  branchId: string;
  role: 'ADMIN' | 'HOD' | 'TEACHER';
  branchIds: string[];
}) {
  return prisma.branch.findFirst({
    where: {
      id: input.branchId,
      collegeId: input.collegeId,
      ...(input.role === 'ADMIN' ? {} : { id: { in: input.branchIds } }),
    },
    select: { id: true, collegeId: true, name: true, code: true, createdAt: true, updatedAt: true },
  });
}

export async function createBranch(input: {
  collegeId: string;
  name: string;
  code: string;
}) {
  return prisma.branch.create({
    data: { collegeId: input.collegeId, name: input.name, code: input.code },
    select: { id: true, collegeId: true, name: true, code: true, createdAt: true, updatedAt: true },
  });
}

export async function updateBranch(input: {
  collegeId: string;
  branchId: string;
  name?: string;
  code?: string;
}) {
  const result = await prisma.branch.updateMany({
    where: { id: input.branchId, collegeId: input.collegeId },
    data: { ...(input.name !== undefined ? { name: input.name } : {}), ...(input.code !== undefined ? { code: input.code } : {}) },
  });
  if (result.count !== 1) return null;
  return prisma.branch.findFirst({
    where: { id: input.branchId, collegeId: input.collegeId },
    select: { id: true, collegeId: true, name: true, code: true, createdAt: true, updatedAt: true },
  });
}

export async function deleteBranch(input: { collegeId: string; branchId: string }) {
  const result = await prisma.branch.deleteMany({
    where: { id: input.branchId, collegeId: input.collegeId },
  });
  return result.count === 1;
}
