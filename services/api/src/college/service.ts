import { prisma } from '../db/prisma.js';

export async function getCollege(collegeId: string) {
  return prisma.college.findUnique({
    where: { id: collegeId },
    select: {
      id: true,
      name: true,
      code: true,
      attendanceThresholdPercent: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export async function updateCollege(
  collegeId: string,
  input: { name?: string; code?: string | null; attendanceThresholdPercent?: number },
) {
  return prisma.college.update({
    where: { id: collegeId },
    data: input,
    select: {
      id: true,
      name: true,
      code: true,
      attendanceThresholdPercent: true,
      createdAt: true,
      updatedAt: true,
    },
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

const calendarSelect = {
  id: true,
  collegeId: true,
  academicYearId: true,
  title: true,
  eventType: true,
  startsOn: true,
  endsOn: true,
  description: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function listCalendarEvents(input: {
  collegeId: string;
  academicYearId?: string;
}) {
  return prisma.academicCalendarEvent.findMany({
    where: {
      collegeId: input.collegeId,
      ...(input.academicYearId ? { academicYearId: input.academicYearId } : {}),
    },
    orderBy: [{ startsOn: 'asc' }, { title: 'asc' }],
    select: calendarSelect,
  });
}

export async function createCalendarEvent(input: {
  collegeId: string;
  academicYearId?: string | null;
  title: string;
  eventType: 'HOLIDAY' | 'EXAM' | 'WORKING_DAY' | 'DEADLINE' | 'EVENT';
  startsOn: Date;
  endsOn: Date;
  description?: string | null;
}) {
  if (input.academicYearId) {
    const year = await prisma.academicYear.findFirst({
      where: { id: input.academicYearId, collegeId: input.collegeId },
      select: { id: true },
    });
    if (!year) return null;
  }
  return prisma.academicCalendarEvent.create({
    data: {
      collegeId: input.collegeId,
      academicYearId: input.academicYearId ?? null,
      title: input.title,
      eventType: input.eventType,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      description: input.description ?? null,
    },
    select: calendarSelect,
  });
}

export async function updateCalendarEvent(input: {
  collegeId: string;
  eventId: string;
  academicYearId?: string | null;
  title?: string;
  eventType?: 'HOLIDAY' | 'EXAM' | 'WORKING_DAY' | 'DEADLINE' | 'EVENT';
  startsOn?: Date;
  endsOn?: Date;
  description?: string | null;
}) {
  const existing = await prisma.academicCalendarEvent.findFirst({
    where: { id: input.eventId, collegeId: input.collegeId },
    select: { id: true, startsOn: true, endsOn: true },
  });
  if (!existing) return { kind: 'NOT_FOUND' as const };

  if (input.academicYearId) {
    const year = await prisma.academicYear.findFirst({
      where: { id: input.academicYearId, collegeId: input.collegeId },
      select: { id: true },
    });
    if (!year) return { kind: 'ACADEMIC_YEAR_NOT_FOUND' as const };
  }

  const nextStartsOn = input.startsOn ?? existing.startsOn;
  const nextEndsOn = input.endsOn ?? existing.endsOn;
  if (nextEndsOn < nextStartsOn) {
    return { kind: 'INVALID_RANGE' as const };
  }

  const event = await prisma.academicCalendarEvent.update({
    where: { id: existing.id },
    data: {
      ...(input.academicYearId !== undefined ? { academicYearId: input.academicYearId } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.eventType !== undefined ? { eventType: input.eventType } : {}),
      ...(input.startsOn !== undefined ? { startsOn: input.startsOn } : {}),
      ...(input.endsOn !== undefined ? { endsOn: input.endsOn } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
    },
    select: calendarSelect,
  });
  return { kind: 'OK' as const, event };
}

export async function deleteCalendarEvent(input: { collegeId: string; eventId: string }) {
  const result = await prisma.academicCalendarEvent.deleteMany({
    where: { id: input.eventId, collegeId: input.collegeId },
  });
  return result.count === 1;
}
