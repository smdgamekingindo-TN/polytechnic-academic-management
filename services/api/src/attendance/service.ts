import { prisma } from '../db/prisma.js';

type Role = 'ADMIN' | 'HOD' | 'TEACHER';
type Status = 'PRESENT' | 'ABSENT';
const recordSelect = {
  id: true, studentId: true, status: true, createdAt: true, updatedAt: true,
  student: { select: { id: true, pin: true, fullName: true } },
  corrections: { orderBy: { createdAt: 'asc' as const }, select: { id: true, previousStatus: true, newStatus: true, reason: true, createdAt: true, actor: { select: { id: true, fullName: true } } } },
};

function scopeWhere(input: { collegeId: string; role: Role; branchIds: string[]; teacherId?: string | null }) {
  return {
    section: {
      branch: { collegeId: input.collegeId },
      ...(input.role === 'HOD' ? { branchId: { in: input.branchIds } } : {}),
    },
    ...(input.role === 'TEACHER' ? { teacherId: input.teacherId ?? '__no_teacher__' } : {}),
  };
}

export async function listAttendanceSessions(input: {
  collegeId: string; role: Role; branchIds: string[]; teacherId?: string | null;
  sectionId?: string; attendanceDate?: string;
}) {
  return prisma.attendanceSession.findMany({
    where: {
      teachingAssignment: {
        ...scopeWhere(input),
        ...(input.sectionId ? { sectionId: input.sectionId } : {}),
      },
      ...(input.attendanceDate ? { attendanceDate: new Date(input.attendanceDate) } : {}),
    },
    orderBy: [{ attendanceDate: 'desc' }, { createdAt: 'desc' }],
    select: {
      id: true, attendanceDate: true, createdAt: true,
      teachingAssignment: {
        select: {
          id: true,
          subject: { select: { id: true, code: true, name: true, type: true } },
          teacher: { select: { id: true, fullName: true } },
          section: { select: { id: true, name: true, yearOfStudy: true, branch: { select: { id: true, code: true, name: true } }, semester: { select: { id: true, number: true, name: true } } } },
        },
      },
      _count: { select: { records: true } },
    },
  });
}

export async function getAttendanceSession(input: {
  collegeId: string; role: Role; branchIds: string[]; teacherId?: string | null; sessionId: string;
}) {
  return prisma.attendanceSession.findFirst({
    where: { id: input.sessionId, teachingAssignment: scopeWhere(input) },
    select: {
      id: true, attendanceDate: true, createdAt: true,
      teachingAssignment: {
        select: {
          id: true, subject: { select: { id: true, code: true, name: true, type: true } },
          teacher: { select: { id: true, fullName: true } },
          section: { select: { id: true, name: true, yearOfStudy: true, branch: { select: { id: true, code: true, name: true } }, semester: { select: { id: true, number: true, name: true } } } },
        },
      },
      records: { orderBy: { student: { fullName: 'asc' } }, select: recordSelect },
    },
  });
}

export async function createAttendanceSession(input: {
  collegeId: string; userId: string; role: Role; branchIds: string[]; teacherId?: string | null;
  teachingAssignmentId: string; attendanceDate: string; records: Array<{ studentId: string; status: Status }>;
}) {
  const assignment = await prisma.teachingAssignment.findFirst({
    where: { id: input.teachingAssignmentId, ...scopeWhere(input) },
    select: { id: true, sectionId: true },
  });
  if (!assignment) return { kind: 'NOT_FOUND' as const };

  const studentIds = input.records.map((record) => record.studentId);
  if (new Set(studentIds).size !== studentIds.length) return { kind: 'DUPLICATE_STUDENTS' as const };
  const enrolled = await prisma.enrollment.findMany({
    where: { sectionId: assignment.sectionId, studentId: { in: studentIds } },
    select: { studentId: true },
  });
  if (enrolled.length !== studentIds.length) return { kind: 'STUDENT_OUTSIDE_SECTION' as const };

  const session = await prisma.$transaction(async (tx) => {
    const created = await tx.attendanceSession.create({
      data: {
        teachingAssignmentId: assignment.id,
        attendanceDate: new Date(input.attendanceDate),
        createdById: input.userId,
        records: { create: input.records.map((record) => ({ studentId: record.studentId, status: record.status })) },
      },
      select: { id: true },
    });
    return created;
  });
  return { kind: 'CREATED' as const, sessionId: session.id };
}

export async function correctAttendanceRecord(input: {
  collegeId: string; userId: string; role: Role; branchIds: string[]; teacherId?: string | null;
  recordId: string; status: Status; reason: string;
}) {
  return prisma.$transaction(async (tx) => {
    const record = await tx.attendanceRecord.findFirst({
      where: {
        id: input.recordId,
        attendanceSession: { teachingAssignment: scopeWhere(input) },
      },
      select: { id: true, status: true },
    });
    if (!record) return { kind: 'NOT_FOUND' as const };
    if (record.status === input.status) return { kind: 'UNCHANGED' as const };
    const updated = await tx.attendanceRecord.update({
      where: { id: record.id }, data: { status: input.status },
      select: { id: true, status: true, updatedAt: true },
    });
    await tx.attendanceCorrection.create({
      data: {
        attendanceRecordId: record.id, actorId: input.userId,
        previousStatus: record.status, newStatus: input.status, reason: input.reason,
      },
    });
    return { kind: 'UPDATED' as const, record: updated };
  });
}
