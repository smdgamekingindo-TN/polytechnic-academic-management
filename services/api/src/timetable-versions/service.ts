import { prisma } from '../db/prisma.js';

export type TimetableScope = {
  userId: string;
  collegeId: string;
  role: 'ADMIN' | 'HOD' | 'TEACHER';
  branchIds: string[];
  teacherId: string | null;
};

function sectionWhere(scope: TimetableScope, sectionId: string) {
  return {
    id: sectionId,
    branch: {
      collegeId: scope.collegeId,
      ...(scope.role === 'HOD' ? { id: { in: scope.branchIds } } : {}),
    },
    ...(scope.role === 'TEACHER' ? { teachingAssignments: { some: { teacherId: scope.teacherId ?? '__no_teacher__' } } } : {}),
  };
}

function timetableWhere(scope: TimetableScope, timetableId: string) {
  return {
    id: timetableId,
    section: {
      branch: {
        collegeId: scope.collegeId,
        ...(scope.role === 'HOD' ? { id: { in: scope.branchIds } } : {}),
      },
      ...(scope.role === 'TEACHER' ? { teachingAssignments: { some: { teacherId: scope.teacherId ?? '__no_teacher__' } } } : {}),
    },
  };
}

const summarySelect = {
  id: true, sectionId: true, version: true, status: true, name: true,
  createdById: true, publishedById: true, generatedAt: true, publishedAt: true,
  createdAt: true, updatedAt: true, _count: { select: { entries: true } },
} as const;

export async function listTimetables(scope: TimetableScope, sectionId: string) {
  const section = await prisma.section.findFirst({ where: sectionWhere(scope, sectionId), select: { id: true } });
  if (!section) return { kind: 'NOT_FOUND' as const };
  const timetables = await prisma.timetableVersion.findMany({
    where: { sectionId },
    orderBy: { version: 'desc' },
    select: summarySelect,
  });
  return { kind: 'OK' as const, timetables };
}

export async function getTimetable(scope: TimetableScope, timetableId: string) {
  const timetable = await prisma.timetableVersion.findFirst({
    where: timetableWhere(scope, timetableId),
    select: {
      ...summarySelect,
      section: {
        select: {
          id: true, name: true, yearOfStudy: true, branchId: true, semesterId: true,
          branch: { select: { id: true, name: true, code: true, collegeId: true } },
          semester: { select: { id: true, number: true, name: true, academicYear: { select: { id: true, name: true } } } },
        },
      },
      entries: {
        orderBy: [{ dayOfWeek: 'asc' }, { periodSlot: { sequence: 'asc' } }],
        select: {
          id: true, dayOfWeek: true, sessionType: true,
          periodSlot: { select: { id: true, sequence: true, label: true, startsAtMinute: true, endsAtMinute: true, type: true } },
          room: { select: { id: true, code: true, name: true, type: true } },
          teachingAssignment: { select: { id: true, teacher: { select: { id: true, fullName: true } }, subject: { select: { id: true, code: true, name: true, type: true } } } },
        },
      },
    },
  });
  if (!timetable) return { kind: 'NOT_FOUND' as const };

  const [workingDays, periodSlots] = await Promise.all([
    prisma.scheduleDay.findMany({
      where: { collegeId: timetable.section.branch.collegeId, isWorking: true },
      orderBy: { dayOfWeek: 'asc' },
      select: { dayOfWeek: true },
    }),
    prisma.periodSlot.findMany({
      where: { collegeId: timetable.section.branch.collegeId },
      orderBy: { sequence: 'asc' },
      select: { id: true, sequence: true, label: true, startsAtMinute: true, endsAtMinute: true, type: true },
    }),
  ]);

  return {
    kind: 'OK' as const,
    timetable: {
      ...timetable,
      weeklySchedule: {
        workingDays: workingDays.map(day => day.dayOfWeek),
        periodSlots,
      },
    },
  };
}

export async function createDraft(scope: TimetableScope, sectionId: string, name?: string) {
  const section = await prisma.section.findFirst({ where: sectionWhere(scope, sectionId), select: { id: true } });
  if (!section) return { kind: 'NOT_FOUND' as const };
  const timetable = await prisma.$transaction(async (tx) => {
    const latest = await tx.timetableVersion.aggregate({ where: { sectionId }, _max: { version: true } });
    return tx.timetableVersion.create({
      data: { sectionId, version: (latest._max.version ?? 0) + 1, status: 'DRAFT', name: name ?? null, createdById: scope.userId },
      select: summarySelect,
    });
  }, { isolationLevel: 'Serializable' });
  return { kind: 'CREATED' as const, timetable };
}

export async function renameDraft(scope: TimetableScope, timetableId: string, name: string | null) {
  const result = await prisma.timetableVersion.updateMany({
    where: { ...timetableWhere(scope, timetableId), status: 'DRAFT' },
    data: { name },
  });
  if (!result.count) return { kind: 'NOT_FOUND_OR_LOCKED' as const };
  const timetable = await prisma.timetableVersion.findFirst({ where: timetableWhere(scope, timetableId), select: summarySelect });
  return { kind: 'OK' as const, timetable };
}

export async function deleteDraft(scope: TimetableScope, timetableId: string) {
  const result = await prisma.timetableVersion.deleteMany({
    where: { ...timetableWhere(scope, timetableId), status: 'DRAFT' },
  });
  return result.count === 1;
}
