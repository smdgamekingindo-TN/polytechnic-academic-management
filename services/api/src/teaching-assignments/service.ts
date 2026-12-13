import { prisma } from '../db/prisma.js';

const assignmentSelect = {
  id: true, teacherId: true, subjectId: true, sectionId: true, createdAt: true,
  teacher: { select: { id: true, teacherCode: true, fullName: true } },
  subject: { select: { id: true, code: true, name: true, type: true } },
  section: {
    select: {
      id: true, name: true, yearOfStudy: true,
      branch: { select: { id: true, name: true, code: true } },
      semester: { select: { id: true, number: true, name: true } },
    },
  },
} as const;

type Role = 'ADMIN' | 'HOD' | 'TEACHER';

export async function listTeachingAssignments(input: {
  collegeId: string; role: Role; branchIds: string[]; teacherId?: string | null;
  branchId?: string; sectionId?: string; teacherFilterId?: string; subjectId?: string;
}) {
  if (input.role === 'TEACHER' && !input.teacherId) return [];
  if (input.role === 'HOD' && input.branchId && !input.branchIds.includes(input.branchId)) return [];
  return prisma.teachingAssignment.findMany({
    where: {
      section: { branch: { collegeId: input.collegeId }, ...(input.role === 'HOD' ? { branchId: { in: input.branchIds } } : {}), ...(input.branchId ? { branchId: input.branchId } : {}) },
      ...(input.role === 'TEACHER' ? { teacherId: input.teacherId! } : {}),
      ...(input.role !== 'TEACHER' && input.teacherFilterId ? { teacherId: input.teacherFilterId } : {}),
      ...(input.sectionId ? { sectionId: input.sectionId } : {}),
      ...(input.subjectId ? { subjectId: input.subjectId } : {}),
    },
    orderBy: [{ section: { yearOfStudy: 'asc' } }, { subject: { name: 'asc' } }, { teacher: { fullName: 'asc' } }],
    select: assignmentSelect,
  });
}

export async function getTeachingAssignment(input: {
  collegeId: string; assignmentId: string; role: Role; branchIds: string[]; teacherId?: string | null;
}) {
  if (input.role === 'TEACHER' && !input.teacherId) return null;
  return prisma.teachingAssignment.findFirst({
    where: {
      id: input.assignmentId,
      section: { branch: { collegeId: input.collegeId }, ...(input.role === 'HOD' ? { branchId: { in: input.branchIds } } : {}) },
      ...(input.role === 'TEACHER' ? { teacherId: input.teacherId! } : {}),
    },
    select: assignmentSelect,
  });
}

export async function createTeachingAssignment(input: {
  collegeId: string; teacherId: string; subjectId: string; sectionId: string;
}) {
  const [teacher, subject, section] = await Promise.all([
    prisma.teacher.findFirst({ where: { id: input.teacherId, collegeId: input.collegeId }, select: { id: true } }),
    prisma.subject.findFirst({ where: { id: input.subjectId, branch: { collegeId: input.collegeId } }, select: { id: true, branchId: true } }),
    prisma.section.findFirst({ where: { id: input.sectionId, branch: { collegeId: input.collegeId } }, select: { id: true, branchId: true } }),
  ]);
  if (!teacher || !subject || !section) return { kind: 'NOT_FOUND' as const };
  if (subject.branchId !== section.branchId) return { kind: 'BRANCH_MISMATCH' as const };
  const assignment = await prisma.teachingAssignment.create({
    data: { teacherId: input.teacherId, subjectId: input.subjectId, sectionId: input.sectionId },
    select: assignmentSelect,
  });
  return { kind: 'CREATED' as const, assignment };
}

export async function deleteTeachingAssignment(collegeId: string, assignmentId: string) {
  const result = await prisma.teachingAssignment.deleteMany({
    where: { id: assignmentId, section: { branch: { collegeId } } },
  });
  return result.count === 1;
}
