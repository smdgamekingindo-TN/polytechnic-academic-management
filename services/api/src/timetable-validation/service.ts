import type { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import type { TimetableScope } from '../timetable-versions/service.js';

type Issue = {
  code: string;
  severity: 'ERROR';
  teachingAssignmentId: string;
  subjectCode: string;
  subjectName: string;
  message: string;
  expected?: number;
  actual?: number;
  dayOfWeek?: number;
  periodSequences?: number[];
};

function timetableWhere(scope: TimetableScope, timetableId: string) {
  return {
    id: timetableId,
    section: {
      branch: {
        collegeId: scope.collegeId,
        ...(scope.role === 'HOD' ? { id: { in: scope.branchIds } } : {}),
      },
      ...(scope.role === 'TEACHER'
        ? { teachingAssignments: { some: { teacherId: scope.teacherId ?? '__no_teacher__' } } }
        : {}),
    },
  };
}

export async function validateTimetable(scope: TimetableScope, timetableId: string, client: Prisma.TransactionClient | typeof prisma = prisma) {
  const timetable = await client.timetableVersion.findFirst({
    where: timetableWhere(scope, timetableId),
    select: {
      id: true,
      version: true,
      status: true,
      sectionId: true,
      section: {
        select: {
          id: true,
          name: true,
          teachingAssignments: {
            orderBy: { subject: { code: 'asc' } },
            select: {
              id: true,
              subject: { select: { code: true, name: true } },
              timetableRequirement: {
                select: {
                  theoryPeriodsPerWeek: true,
                  practicalPeriodsPerWeek: true,
                  practicalSessionLength: true,
                },
              },
            },
          },
        },
      },
      entries: {
        select: {
          teachingAssignmentId: true,
          dayOfWeek: true,
          sessionType: true,
          periodSlot: {
            select: {
              sequence: true,
              startsAtMinute: true,
              endsAtMinute: true,
            },
          },
        },
      },
    },
  });

  if (!timetable) return { kind: 'NOT_FOUND' as const };

  const issues: Issue[] = [];
  const entriesByAssignment = new Map<string, typeof timetable.entries>();
  for (const entry of timetable.entries) {
    const current = entriesByAssignment.get(entry.teachingAssignmentId) ?? [];
    current.push(entry);
    entriesByAssignment.set(entry.teachingAssignmentId, current);
  }

  for (const assignment of timetable.section.teachingAssignments) {
    const requirement = assignment.timetableRequirement;
    const assignmentEntries = entriesByAssignment.get(assignment.id) ?? [];
    const actualTheory = assignmentEntries.filter(entry => entry.sessionType === 'THEORY').length;
    const actualPractical = assignmentEntries.filter(entry => entry.sessionType === 'PRACTICAL').length;
    const base = {
      teachingAssignmentId: assignment.id,
      subjectCode: assignment.subject.code,
      subjectName: assignment.subject.name,
    };

    if (!requirement) {
      issues.push({
        ...base,
        code: 'WEEKLY_REQUIREMENT_MISSING',
        severity: 'ERROR',
        message: 'No weekly timetable requirement is configured for this teaching assignment.',
      });
      continue;
    }

    if (actualTheory !== requirement.theoryPeriodsPerWeek) {
      issues.push({
        ...base,
        code: 'THEORY_PERIOD_TOTAL_MISMATCH',
        severity: 'ERROR',
        message: 'The scheduled theory period count does not match the weekly requirement.',
        expected: requirement.theoryPeriodsPerWeek,
        actual: actualTheory,
      });
    }

    if (actualPractical !== requirement.practicalPeriodsPerWeek) {
      issues.push({
        ...base,
        code: 'PRACTICAL_PERIOD_TOTAL_MISMATCH',
        severity: 'ERROR',
        message: 'The scheduled practical period count does not match the weekly requirement.',
        expected: requirement.practicalPeriodsPerWeek,
        actual: actualPractical,
      });
    }

    if (requirement.practicalPeriodsPerWeek > 0) {
      if (requirement.practicalPeriodsPerWeek % requirement.practicalSessionLength !== 0) {
        issues.push({
          ...base,
          code: 'PRACTICAL_TOTAL_NOT_DIVISIBLE_BY_SESSION_LENGTH',
          severity: 'ERROR',
          message: 'The practical period requirement must be divisible by the configured consecutive session length.',
          expected: requirement.practicalSessionLength,
          actual: requirement.practicalPeriodsPerWeek,
        });
      }

      const practicalEntries = assignmentEntries
        .filter(entry => entry.sessionType === 'PRACTICAL')
        .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.periodSlot.sequence - b.periodSlot.sequence);
      let block: typeof practicalEntries = [];

      const checkBlock = (current: typeof practicalEntries) => {
        if (current.length === 0) return;
        if (current.length !== requirement.practicalSessionLength) {
          issues.push({
            ...base,
            code: 'PRACTICAL_BLOCK_LENGTH_MISMATCH',
            severity: 'ERROR',
            message: 'A practical session is not the configured number of consecutive periods.',
            expected: requirement.practicalSessionLength,
            actual: current.length,
            dayOfWeek: current[0]!.dayOfWeek,
            periodSequences: current.map(entry => entry.periodSlot.sequence),
          });
        }
      };

      for (const entry of practicalEntries) {
        const previous = block.at(-1);
        const isConsecutive = previous
          && previous.dayOfWeek === entry.dayOfWeek
          && entry.periodSlot.sequence === previous.periodSlot.sequence + 1
          && entry.periodSlot.startsAtMinute === previous.periodSlot.endsAtMinute;
        if (block.length > 0 && !isConsecutive) {
          checkBlock(block);
          block = [];
        }
        block.push(entry);
      }
      checkBlock(block);
    }
  }

  return {
    kind: 'OK' as const,
    validation: {
      timetableId: timetable.id,
      sectionId: timetable.sectionId,
      sectionName: timetable.section.name,
      version: timetable.version,
      status: timetable.status,
      valid: issues.length === 0,
      issueCount: issues.length,
      issues,
    },
  };
}
