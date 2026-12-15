import { prisma } from '../db/prisma.js';
import { generateWeeklySchedule, type GeneratorInput } from './engine.js';
import { validateTimetable } from '../timetable-validation/service.js';
import type { TimetableScope } from '../timetable-versions/service.js';

type FailureKind =
  | 'NOT_FOUND'
  | 'NOT_DRAFT'
  | 'MISSING_CONFIGURATION'
  | 'MISSING_REQUIREMENTS'
  | 'GENERATION_FAILED'
  | 'VALIDATION_FAILED';

type GenerationFailure = {
  kind: FailureKind;
  message: string;
  code?: string;
  teachingAssignmentIds?: string[];
  suggestions?: string[];
  elapsedMs?: number;
  validation?: unknown;
};

class RollbackGeneration extends Error {
  constructor(readonly failure: GenerationFailure) {
    super(failure.message);
  }
}

function timetableWhere(scope: TimetableScope, timetableId: string) {
  return {
    id: timetableId,
    section: {
      branch: {
        collegeId: scope.collegeId,
        ...(scope.role === 'HOD' ? { id: { in: scope.branchIds } } : {}),
      },
    },
  };
}

export async function generateTimetable(scope: TimetableScope, timetableId: string) {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const timetable = await tx.timetableVersion.findFirst({
        where: { ...timetableWhere(scope, timetableId), status: 'DRAFT' },
        select: {
          id: true,
          sectionId: true,
          section: {
            select: {
              id: true,
              branchId: true,
              branch: { select: { collegeId: true } },
              enrollments: { select: { id: true } },
              teachingAssignments: {
                orderBy: { subject: { code: 'asc' } },
                select: {
                  id: true,
                  teacherId: true,
                  timetableRequirement: {
                    select: {
                      theoryPeriodsPerWeek: true,
                      practicalPeriodsPerWeek: true,
                      practicalSessionLength: true,
                      requiredLabId: true,
                    },
                  },
                },
              },
            },
          },
        },
      });
      if (!timetable) {
        const visible = await tx.timetableVersion.findFirst({
          where: timetableWhere(scope, timetableId),
          select: { id: true, status: true },
        });
        if (!visible) throw new RollbackGeneration({ kind: 'NOT_FOUND', message: 'The timetable was not found in your accessible scope.' });
        throw new RollbackGeneration({ kind: 'NOT_DRAFT', message: 'Only draft timetables can be generated or regenerated.' });
      }

      const assignments = timetable.section.teachingAssignments;
      const missing = assignments.filter(item => !item.timetableRequirement);
      if (missing.length) {
        throw new RollbackGeneration({
          kind: 'MISSING_REQUIREMENTS',
          message: 'Every teaching assignment in this section must have a weekly timetable requirement before generation.',
          teachingAssignmentIds: missing.map(item => item.id),
        });
      }

      const [days, slots, rooms] = await Promise.all([
        tx.scheduleDay.findMany({
          where: { collegeId: timetable.section.branch.collegeId, isWorking: true },
          orderBy: { dayOfWeek: 'asc' },
          select: { dayOfWeek: true },
        }),
        tx.periodSlot.findMany({
          where: { collegeId: timetable.section.branch.collegeId },
          orderBy: { sequence: 'asc' },
          select: { id: true, sequence: true, startsAtMinute: true, endsAtMinute: true, type: true },
        }),
        tx.room.findMany({
          where: {
            collegeId: timetable.section.branch.collegeId,
            isActive: true,
            OR: [{ branchId: null }, { branchId: timetable.section.branchId }],
          },
          orderBy: { id: 'asc' },
          select: { id: true, type: true, capacity: true, equipment: true },
        }),
      ]);
      if (!days.length || !slots.some(slot => slot.type === 'PERIOD') || !rooms.length) {
        throw new RollbackGeneration({
          kind: 'MISSING_CONFIGURATION',
          message: 'Configure at least one working day, one lesson period slot, and one active room before generating a timetable.',
        });
      }

      const teacherIds = [...new Set(assignments.map(item => item.teacherId))];
      const roomIds = rooms.map(room => room.id);
      const [unavailable, publishedEntries] = await Promise.all([
        tx.timetableUnavailability.findMany({
          where: {
            OR: [
              { sectionId: timetable.sectionId },
              { teacherId: { in: teacherIds } },
              { roomId: { in: roomIds } },
            ],
          },
          select: {
            teacherId: true,
            roomId: true,
            sectionId: true,
            dayOfWeek: true,
            startsAtMinute: true,
            endsAtMinute: true,
          },
        }),
        tx.timetableEntry.findMany({
          where: {
            timetableVersion: {
              status: 'PUBLISHED',
              section: { branch: { collegeId: timetable.section.branch.collegeId } },
            },
            OR: [
              { teachingAssignment: { teacherId: { in: teacherIds } } },
              { roomId: { in: roomIds } },
            ],
          },
          select: {
            dayOfWeek: true,
            roomId: true,
            periodSlot: { select: { startsAtMinute: true, endsAtMinute: true } },
            teachingAssignment: { select: { teacherId: true } },
          },
        }),
      ]);

      const input: GeneratorInput = {
        sectionId: timetable.sectionId,
        workingDays: days.map(day => day.dayOfWeek),
        slots,
        rooms,
        sectionEnrollmentCount: timetable.section.enrollments.length,
        requirements: assignments.map(item => ({
          teachingAssignmentId: item.id,
          teacherId: item.teacherId,
          theoryPeriodsPerWeek: item.timetableRequirement!.theoryPeriodsPerWeek,
          practicalPeriodsPerWeek: item.timetableRequirement!.practicalPeriodsPerWeek,
          practicalSessionLength: item.timetableRequirement!.practicalSessionLength,
          requiredLabId: item.timetableRequirement!.requiredLabId,
        })),
        unavailability: unavailable.flatMap(item => [
          ...(item.sectionId ? [{ resourceType: 'SECTION' as const, resourceId: item.sectionId, dayOfWeek: item.dayOfWeek, startsAtMinute: item.startsAtMinute, endsAtMinute: item.endsAtMinute }] : []),
          ...(item.teacherId ? [{ resourceType: 'TEACHER' as const, resourceId: item.teacherId, dayOfWeek: item.dayOfWeek, startsAtMinute: item.startsAtMinute, endsAtMinute: item.endsAtMinute }] : []),
          ...(item.roomId ? [{ resourceType: 'ROOM' as const, resourceId: item.roomId, dayOfWeek: item.dayOfWeek, startsAtMinute: item.startsAtMinute, endsAtMinute: item.endsAtMinute }] : []),
        ]),
        existingEntries: publishedEntries.map(item => ({
          dayOfWeek: item.dayOfWeek,
          startsAtMinute: item.periodSlot.startsAtMinute,
          endsAtMinute: item.periodSlot.endsAtMinute,
          teacherId: item.teachingAssignment.teacherId,
          roomId: item.roomId,
        })),
      };

      const generated = generateWeeklySchedule(input);
      if (!generated.ok) {
        throw new RollbackGeneration({
          kind: 'GENERATION_FAILED',
          message: generated.message,
          code: generated.code,
          teachingAssignmentIds: generated.teachingAssignmentIds,
          suggestions: generated.suggestions,
          elapsedMs: generated.elapsedMs,
        });
      }

      await tx.timetableEntry.deleteMany({ where: { timetableVersionId: timetable.id } });
      if (generated.entries.length) {
        await tx.timetableEntry.createMany({
          data: generated.entries.map(entry => ({
            timetableVersionId: timetable.id,
            dayOfWeek: entry.dayOfWeek,
            periodSlotId: entry.periodSlotId,
            teachingAssignmentId: entry.teachingAssignmentId,
            roomId: entry.roomId,
            sessionType: entry.sessionType,
          })),
        });
      }

      const validation = await validateTimetable(scope, timetable.id, tx);
      if (validation.kind !== 'OK' || !validation.validation.valid) {
        throw new RollbackGeneration({
          kind: 'VALIDATION_FAILED',
          message: 'The generated timetable failed the persisted timetable validation checks. Existing draft entries were preserved.',
          validation: validation.kind === 'OK' ? validation.validation : undefined,
        });
      }

      const updated = await tx.timetableVersion.update({
        where: { id: timetable.id },
        data: { generatedAt: new Date() },
        select: { id: true, sectionId: true, version: true, status: true, generatedAt: true },
      });
      return {
        timetable: updated,
        entryCount: generated.entries.length,
        searchNodes: generated.searchNodes,
        softScore: generated.softScore,
        softBreakdown: generated.softBreakdown,
        elapsedMs: generated.elapsedMs,
        validation: validation.validation,
      };
    }, { isolationLevel: 'Serializable' });
    return { kind: 'OK' as const, ...result };
  } catch (error) {
    if (error instanceof RollbackGeneration) return error.failure;
    throw error;
  }
}
