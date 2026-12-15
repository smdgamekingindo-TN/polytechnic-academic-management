import { prisma } from '../db/prisma.js';
import type { TimetableScope } from '../timetable-versions/service.js';

type EntryInput = { dayOfWeek: number; periodSlotId: string; teachingAssignmentId: string; roomId: string | null; sessionType: 'THEORY' | 'PRACTICAL' };
type Failure = 'NOT_FOUND' | 'LOCKED' | 'INVALID_ASSIGNMENT' | 'INVALID_SLOT' | 'NON_WORKING_DAY' | 'INVALID_ROOM' | 'ROOM_CAPACITY' | 'REQUIRED_LAB_MISMATCH' | 'SECTION_UNAVAILABLE' | 'TEACHER_UNAVAILABLE' | 'ROOM_UNAVAILABLE' | 'SECTION_CONFLICT' | 'TEACHER_CONFLICT' | 'ROOM_CONFLICT';

const entrySelect = {
  id: true, timetableVersionId: true, dayOfWeek: true, sessionType: true,
  periodSlot: { select: { id: true, sequence: true, label: true, startsAtMinute: true, endsAtMinute: true, type: true } },
  room: { select: { id: true, code: true, name: true, type: true, capacity: true } },
  teachingAssignment: { select: { id: true, teacher: { select: { id: true, fullName: true } }, subject: { select: { id: true, code: true, name: true, type: true } } } },
} as const;

function accessibleTimetableWhere(scope: TimetableScope, timetableId: string) {
  return {
    id: timetableId,
    section: { branch: { collegeId: scope.collegeId, ...(scope.role === 'HOD' ? { id: { in: scope.branchIds } } : {}) } },
  };
}

async function validateAndSave(scope: TimetableScope, timetableId: string, input: EntryInput, entryId?: string) {
  return prisma.$transaction(async (tx) => {
    const timetable = await tx.timetableVersion.findFirst({
      where: { ...accessibleTimetableWhere(scope, timetableId), status: { in: ['DRAFT', 'GENERATED'] } },
      select: { id: true, sectionId: true },
    });
    if (!timetable) return { kind: 'LOCKED' as const };

    const assignment = await tx.teachingAssignment.findFirst({
      where: {
        id: input.teachingAssignmentId,
        sectionId: timetable.sectionId,
        section: { branch: { collegeId: scope.collegeId } },
        ...(scope.role === 'TEACHER' ? { teacherId: scope.teacherId ?? '__no_teacher__' } : {}),
      },
      select: { id: true, teacherId: true },
    });
    if (!assignment) return { kind: 'INVALID_ASSIGNMENT' as const };

    const slot = await tx.periodSlot.findFirst({
      where: { id: input.periodSlotId, collegeId: scope.collegeId },
      select: { id: true, type: true, startsAtMinute: true, endsAtMinute: true },
    });
    if (!slot || slot.type !== 'PERIOD') return { kind: 'INVALID_SLOT' as const };

    const workingDay = await tx.scheduleDay.findFirst({
      where: { collegeId: scope.collegeId, dayOfWeek: input.dayOfWeek, isWorking: true },
      select: { id: true },
    });
    if (!workingDay) return { kind: 'NON_WORKING_DAY' as const };

    const section = await tx.section.findUnique({
      where: { id: timetable.sectionId },
      select: { id: true, branchId: true, enrollments: { select: { id: true } } },
    });
    if (!section) return { kind: 'NOT_FOUND' as const };
    const room = input.roomId ? await tx.room.findFirst({
      where: {
        id: input.roomId, collegeId: scope.collegeId, isActive: true,
        OR: [{ branchId: null }, { branchId: section.branchId }],
      },
      select: { id: true, type: true, capacity: true },
    }) : null;
    if (input.roomId && !room) return { kind: 'INVALID_ROOM' as const };
    if (room && room.capacity < section.enrollments.length) return { kind: 'ROOM_CAPACITY' as const };
    if (room && ((input.sessionType === 'PRACTICAL' && room.type !== 'LABORATORY') || (input.sessionType === 'THEORY' && room.type !== 'CLASSROOM'))) return { kind: 'INVALID_ROOM' as const };

    const requirement = await tx.timetableRequirement.findUnique({
      where: { teachingAssignmentId: assignment.id },
      select: { requiredLabId: true },
    });
    if (room && input.sessionType === 'PRACTICAL' && requirement?.requiredLabId && requirement.requiredLabId !== room.id) return { kind: 'REQUIRED_LAB_MISMATCH' as const };

    const overlap = { lt: slot.endsAtMinute };
    const overlapStart = { gt: slot.startsAtMinute };
    const unavailable = await tx.timetableUnavailability.findMany({
      where: {
        dayOfWeek: input.dayOfWeek,
        OR: [
          { sectionId: timetable.sectionId, startsAtMinute: overlap, endsAtMinute: overlapStart },
          { teacherId: assignment.teacherId, startsAtMinute: overlap, endsAtMinute: overlapStart },
          ...(room ? [{ roomId: room.id, startsAtMinute: overlap, endsAtMinute: overlapStart }] : []),
        ],
      },
      select: { sectionId: true, teacherId: true, roomId: true },
    });
    if (unavailable.some(item => item.sectionId)) return { kind: 'SECTION_UNAVAILABLE' as const };
    if (unavailable.some(item => item.teacherId)) return { kind: 'TEACHER_UNAVAILABLE' as const };
    if (unavailable.some(item => item.roomId)) return { kind: 'ROOM_UNAVAILABLE' as const };

    const candidates = await tx.timetableEntry.findMany({
      where: {
        dayOfWeek: input.dayOfWeek,
        ...(entryId ? { id: { not: entryId } } : {}),
        OR: [
          { timetableVersionId: timetableId },
          {
            timetableVersion: { status: 'PUBLISHED' },
            OR: [{ teachingAssignment: { teacherId: assignment.teacherId } }, ...(room ? [{ roomId: room.id }] : [])],
          },
        ],
      },
      select: {
        id: true, roomId: true, timetableVersionId: true,
        periodSlot: { select: { startsAtMinute: true, endsAtMinute: true } },
        teachingAssignment: { select: { teacherId: true } },
      },
    });
    const collides = candidates.filter(candidate =>
      candidate.periodSlot.startsAtMinute < slot.endsAtMinute && candidate.periodSlot.endsAtMinute > slot.startsAtMinute,
    );
    if (collides.some(candidate => candidate.timetableVersionId === timetableId)) return { kind: 'SECTION_CONFLICT' as const };
    if (collides.some(candidate => candidate.teachingAssignment.teacherId === assignment.teacherId)) return { kind: 'TEACHER_CONFLICT' as const };
    if (room && collides.some(candidate => candidate.roomId === room.id)) return { kind: 'ROOM_CONFLICT' as const };

    const saved = entryId
      ? await tx.timetableEntry.update({ where: { id: entryId }, data: input, select: entrySelect })
      : await tx.timetableEntry.create({ data: { ...input, timetableVersionId: timetableId }, select: entrySelect });
    return { kind: 'OK' as const, entry: saved };
  }, { isolationLevel: 'Serializable' });
}

export async function createEntry(scope: TimetableScope, timetableId: string, input: EntryInput) {
  const exists = await prisma.timetableVersion.findFirst({ where: accessibleTimetableWhere(scope, timetableId), select: { id: true } });
  if (!exists) return { kind: 'NOT_FOUND' as const };
  return validateAndSave(scope, timetableId, input);
}

export async function updateEntry(scope: TimetableScope, timetableId: string, entryId: string, input: EntryInput) {
  const entry = await prisma.timetableEntry.findFirst({
    where: { id: entryId, timetableVersionId: timetableId, timetableVersion: accessibleTimetableWhere(scope, timetableId) },
    select: { id: true },
  });
  if (!entry) return { kind: 'NOT_FOUND' as const };
  return validateAndSave(scope, timetableId, input, entryId);
}

export async function deleteEntry(scope: TimetableScope, timetableId: string, entryId: string) {
  const result = await prisma.timetableEntry.deleteMany({
    where: {
      id: entryId, timetableVersionId: timetableId,
      timetableVersion: { ...accessibleTimetableWhere(scope, timetableId), status: { in: ['DRAFT', 'GENERATED'] } },
    },
  });
  return result.count === 1;
}
