import { createHash } from 'node:crypto';
import { prisma } from '../db/prisma.js';

type Role = 'ADMIN' | 'HOD' | 'TEACHER';
type MarkInput = { studentId: string; marks: number; reason?: string };

function assignmentScope(input: { collegeId: string; role: Role; branchIds: string[]; teacherId?: string | null }) {
  return {
    section: {
      branch: { collegeId: input.collegeId },
      ...(input.role === 'HOD' ? { branchId: { in: input.branchIds } } : {}),
    },
    ...(input.role === 'TEACHER' ? { teacherId: input.teacherId ?? '__no_teacher__' } : {}),
  };
}

const assessmentInclude = {
  teachingAssignment: {
    select: {
      id: true,
      teacher: { select: { id: true, fullName: true } },
      subject: { select: { id: true, code: true, name: true, type: true } },
      section: { select: { id: true, name: true, yearOfStudy: true, branch: { select: { id: true, code: true, name: true } }, semester: { select: { id: true, number: true, name: true, academicYear: { select: { id: true, name: true } } } } } },
    },
  },
  entries: {
    orderBy: { student: { fullName: 'asc' as const } },
    select: {
      id: true, studentId: true, marks: true, updatedAt: true,
      student: { select: { id: true, pin: true, fullName: true } },
      corrections: { orderBy: { createdAt: 'asc' as const }, select: { id: true, previousMarks: true, newMarks: true, reason: true, createdAt: true, actor: { select: { id: true, fullName: true } } } },
    },
  },
};

export async function listAssessments(input: {
  collegeId: string; role: Role; branchIds: string[]; teacherId?: string | null; teachingAssignmentId?: string;
}) {
  return prisma.assessment.findMany({
    where: {
      teachingAssignment: {
        ...assignmentScope(input),
        ...(input.teachingAssignmentId ? { id: input.teachingAssignmentId } : {}),
      },
    },
    orderBy: [{ createdAt: 'desc' }],
    include: assessmentInclude,
  });
}

export async function getAssessment(input: {
  collegeId: string; role: Role; branchIds: string[]; teacherId?: string | null; assessmentId: string;
}) {
  return prisma.assessment.findFirst({
    where: { id: input.assessmentId, teachingAssignment: assignmentScope(input) },
    include: assessmentInclude,
  });
}

export async function createAssessment(input: {
  collegeId: string; role: Role; branchIds: string[]; teacherId?: string | null; userId: string;
  teachingAssignmentId: string; title: string; category: string; maxMarks: number; assessmentDate?: string;
}) {
  const assignment = await prisma.teachingAssignment.findFirst({
    where: { id: input.teachingAssignmentId, ...assignmentScope(input) },
    select: { id: true },
  });
  if (!assignment) return null;
  return prisma.assessment.create({
    data: {
      teachingAssignmentId: assignment.id, title: input.title, category: input.category,
      maxMarks: input.maxMarks, createdById: input.userId,
      ...(input.assessmentDate ? { assessmentDate: new Date(input.assessmentDate) } : {}),
    },
    include: assessmentInclude,
  });
}

export async function saveMarks(input: {
  collegeId: string; role: Role; branchIds: string[]; teacherId?: string | null; userId: string;
  assessmentId: string; entries: MarkInput[]; clientRequestId?: string;
}) {
  const assessment = await prisma.assessment.findFirst({
    where: { id: input.assessmentId, teachingAssignment: assignmentScope(input) },
    select: { id: true, status: true, maxMarks: true, teachingAssignment: { select: { sectionId: true } } },
  });
  if (!assessment) return { kind: 'NOT_FOUND' as const };

  const payloadHash = createHash('sha256')
    .update(JSON.stringify(input.entries
      .map(entry => ({
        studentId: entry.studentId,
        marks: entry.marks,
        ...(entry.reason ? { reason: entry.reason.trim() } : {}),
      }))
      .sort((a, b) => a.studentId.localeCompare(b.studentId))))
    .digest('hex');

  if (input.clientRequestId) {
    const existing = await prisma.markSubmission.findUnique({
      where: { clientRequestId: input.clientRequestId },
      select: { assessmentId: true, submittedById: true, payloadHash: true },
    });
    if (existing) {
      return existing.assessmentId === input.assessmentId &&
          existing.submittedById === input.userId &&
          existing.payloadHash === payloadHash
        ? { kind: 'REPLAYED' as const }
        : { kind: 'IDEMPOTENCY_CONFLICT' as const };
    }
  }

  if (assessment.status !== 'DRAFT') return { kind: 'LOCKED' as const };
  if (new Set(input.entries.map(entry => entry.studentId)).size !== input.entries.length) return { kind: 'DUPLICATE_STUDENTS' as const };
  const maxMarks = Number(assessment.maxMarks);
  if (input.entries.some(entry => !Number.isFinite(entry.marks) || entry.marks < 0 || entry.marks > maxMarks)) return { kind: 'INVALID_MARKS' as const };
  if (input.entries.some(entry => entry.reason !== undefined && entry.reason.trim().length < 3)) return { kind: 'INVALID_REASON' as const };

  const studentIds = input.entries.map(entry => entry.studentId);
  const enrolled = await prisma.enrollment.findMany({
    where: { sectionId: assessment.teachingAssignment.sectionId, studentId: { in: studentIds } },
    select: { studentId: true },
  });
  if (enrolled.length !== studentIds.length) return { kind: 'STUDENT_OUTSIDE_SECTION' as const };
  const existingEntries = await prisma.markEntry.findMany({
    where: { assessmentId: assessment.id, studentId: { in: studentIds } },
    select: { studentId: true, marks: true },
  });
  const existingByStudent = new Map(existingEntries.map(entry => [entry.studentId, Number(entry.marks)]));
  if (input.entries.some(entry => existingByStudent.has(entry.studentId) &&
    existingByStudent.get(entry.studentId) !== entry.marks && !entry.reason)) {
    return { kind: 'INVALID_REASON' as const };
  }

  try {
    await prisma.$transaction(async tx => {
      if (input.clientRequestId) {
        await tx.markSubmission.create({
          data: {
            clientRequestId: input.clientRequestId,
            assessmentId: assessment.id,
            submittedById: input.userId,
            payloadHash,
          },
        });
      }
      for (const entry of input.entries) {
        const existing = await tx.markEntry.findUnique({
          where: { assessmentId_studentId: { assessmentId: assessment.id, studentId: entry.studentId } },
          select: { id: true, marks: true },
        });
        if (!existing) {
          await tx.markEntry.create({ data: { assessmentId: assessment.id, studentId: entry.studentId, marks: entry.marks } });
        } else if (Number(existing.marks) !== entry.marks) {
          await tx.markEntry.update({ where: { id: existing.id }, data: { marks: entry.marks } });
          await tx.markCorrection.create({
            data: { markEntryId: existing.id, actorId: input.userId, previousMarks: existing.marks, newMarks: entry.marks, reason: entry.reason!.trim() },
          });
        }
      }
    });
    return { kind: 'OK' as const };
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      if (input.clientRequestId) {
        const existing = await prisma.markSubmission.findUnique({
          where: { clientRequestId: input.clientRequestId },
          select: { assessmentId: true, submittedById: true, payloadHash: true },
        });
        if (existing) {
          return existing.assessmentId === input.assessmentId &&
              existing.submittedById === input.userId &&
              existing.payloadHash === payloadHash
            ? { kind: 'REPLAYED' as const }
            : { kind: 'IDEMPOTENCY_CONFLICT' as const };
        }
      }
      // A different request inserted the same assessment/student entry first.
      // The transaction rolled back, so the caller must reload and review.
      return { kind: 'CONCURRENT_CONFLICT' as const };
    }
    throw error;
  }
}

export async function finalizeAssessment(input: {
  collegeId: string; role: Role; branchIds: string[]; assessmentId: string; userId: string;
}) {
  return prisma.$transaction(async tx => {
    const assessment = await tx.assessment.findFirst({
      where: { id: input.assessmentId, teachingAssignment: assignmentScope(input) },
      select: { id: true, status: true, teachingAssignment: { select: { sectionId: true } }, entries: { select: { studentId: true } } },
    });
    if (!assessment) return { kind: 'NOT_FOUND' as const };
    if (assessment.status !== 'DRAFT') return { kind: 'LOCKED' as const };
    const rosterCount = await tx.enrollment.count({ where: { sectionId: assessment.teachingAssignment.sectionId } });
    if (rosterCount === 0 || assessment.entries.length !== rosterCount) return { kind: 'INCOMPLETE' as const };
    const updated = await tx.assessment.update({
      where: { id: assessment.id }, data: { status: 'FINALIZED', finalizedAt: new Date() },
      select: { id: true, status: true, finalizedAt: true },
    });
    return { kind: 'OK' as const, assessment: updated };
  });
}
