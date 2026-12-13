import { prisma } from '../db/prisma.js';

const requirementSelect = {
  id: true,
  teachingAssignmentId: true,
  theoryPeriodsPerWeek: true,
  practicalPeriodsPerWeek: true,
  practicalSessionLength: true,
  requiredLabId: true,
  createdAt: true,
  updatedAt: true,
  requiredLab: { select: { id: true, code: true, name: true, type: true } },
} as const;

type Scope = { collegeId: string; role: 'ADMIN' | 'HOD' | 'TEACHER'; branchIds: string[]; teacherId: string | null };

async function accessibleAssignment(scope: Scope, assignmentId: string) {
  const assignment = await prisma.teachingAssignment.findFirst({
    where: {
      id: assignmentId,
      section: { branch: { collegeId: scope.collegeId }, ...(scope.role === 'HOD' ? { branchId: { in: scope.branchIds } } : {}) },
      ...(scope.role === 'TEACHER' ? { teacherId: scope.teacherId ?? '__no_teacher__' } : {}),
    },
    select: { id: true, section: { select: { branchId: true } } },
  });
  return assignment;
}

export async function getRequirement(scope: Scope, assignmentId: string) {
  const assignment = await accessibleAssignment(scope, assignmentId);
  if (!assignment) return { kind: 'NOT_FOUND' as const };
  const requirement = await prisma.timetableRequirement.findUnique({ where: { teachingAssignmentId: assignmentId }, select: requirementSelect });
  return { kind: 'OK' as const, requirement };
}

export async function saveRequirement(input: Scope & {
  assignmentId: string;
  theoryPeriodsPerWeek: number;
  practicalPeriodsPerWeek: number;
  practicalSessionLength: number;
  requiredLabId?: string | null;
}) {
  const assignment = await accessibleAssignment(input, input.assignmentId);
  if (!assignment) return { kind: 'NOT_FOUND' as const };
  if (input.requiredLabId) {
    const lab = await prisma.room.findFirst({
      where: {
        id: input.requiredLabId,
        collegeId: input.collegeId,
        type: 'LABORATORY',
        isActive: true,
        OR: [{ branchId: null }, { branchId: assignment.section.branchId }],
      },
      select: { id: true },
    });
    if (!lab) return { kind: 'LAB_NOT_FOUND' as const };
  }
  const { assignmentId, collegeId: _collegeId, role: _role, branchIds: _branchIds, teacherId: _teacherId, ...data } = input;
  const requirement = await prisma.timetableRequirement.upsert({
    where: { teachingAssignmentId: assignmentId },
    create: { teachingAssignmentId: assignmentId, ...data },
    update: data,
    select: requirementSelect,
  });
  return { kind: 'OK' as const, requirement };
}

export async function deleteRequirement(scope: Scope, assignmentId: string) {
  const assignment = await accessibleAssignment(scope, assignmentId);
  if (!assignment) return { kind: 'NOT_FOUND' as const };
  const result = await prisma.timetableRequirement.deleteMany({ where: { teachingAssignmentId: assignmentId } });
  return { kind: 'OK' as const, deleted: result.count === 1 };
}
