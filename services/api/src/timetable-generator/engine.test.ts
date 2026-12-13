import { describe, expect, it } from 'vitest';
import { generateWeeklySchedule, type GeneratorInput } from './engine.js';

const base = (): GeneratorInput => ({
  sectionId: 'section-1',
  workingDays: [1, 2],
  slots: [
    { id: 'p1', sequence: 1, startsAtMinute: 540, endsAtMinute: 585, type: 'PERIOD' },
    { id: 'break', sequence: 2, startsAtMinute: 585, endsAtMinute: 600, type: 'BREAK' },
    { id: 'p2', sequence: 3, startsAtMinute: 600, endsAtMinute: 645, type: 'PERIOD' },
    { id: 'p3', sequence: 4, startsAtMinute: 645, endsAtMinute: 690, type: 'PERIOD' },
    { id: 'p4', sequence: 5, startsAtMinute: 700, endsAtMinute: 745, type: 'PERIOD' },
  ],
  rooms: [
    { id: 'class-a', type: 'CLASSROOM', capacity: 60, equipment: [] },
    { id: 'lab-a', type: 'LABORATORY', capacity: 60, equipment: ['PLC'] },
  ],
  sectionEnrollmentCount: 45,
  requirements: [
    { teachingAssignmentId: 'a1', teacherId: 't1', theoryPeriodsPerWeek: 2, practicalPeriodsPerWeek: 2, practicalSessionLength: 2, requiredLabId: 'lab-a' },
  ],
  unavailability: [],
});

describe('weekly timetable generation engine', () => {
  it('allocates all theory periods and a consecutive practical block', () => {
    const result = generateWeeklySchedule(base());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entries.filter(entry => entry.sessionType === 'THEORY')).toHaveLength(2);
    const practical = result.entries.filter(entry => entry.sessionType === 'PRACTICAL');
    expect(practical).toHaveLength(2);
    expect(practical[0]!.dayOfWeek).toBe(practical[1]!.dayOfWeek);
    expect(['p2:p3', 'p3:p4']).toContain(practical.map(entry => entry.periodSlotId).join(':'));
    expect(new Set(practical.map(entry => entry.roomId))).toEqual(new Set(['lab-a']));
  });

  it('never allocates break slots or bridges a break', () => {
    const input = base();
    input.requirements = [{ teachingAssignmentId: 'a1', teacherId: 't1', theoryPeriodsPerWeek: 0, practicalPeriodsPerWeek: 2, practicalSessionLength: 2, requiredLabId: 'lab-a' }];
    const result = generateWeeklySchedule(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entries.some(entry => entry.periodSlotId === 'break')).toBe(false);
    expect(result.entries).toHaveLength(2);
  });

  it('rejects practical totals that cannot form complete blocks', () => {
    const input = base();
    input.requirements[0]!.practicalPeriodsPerWeek = 3;
    const result = generateWeeklySchedule(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('INVALID_REQUIREMENTS');
  });

  it('respects room capacity, required lab and equipment', () => {
    const input = base();
    input.rooms = [{ id: 'small-lab', type: 'LABORATORY', capacity: 10, equipment: [] }];
    const result = generateWeeklySchedule(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('INSUFFICIENT_CAPACITY');
  });

  it('respects teacher and room unavailability windows', () => {
    const input = base();
    input.requirements = [{ teachingAssignmentId: 'a1', teacherId: 't1', theoryPeriodsPerWeek: 1, practicalPeriodsPerWeek: 0, practicalSessionLength: 1, requiredLabId: null }];
    input.unavailability = [{ resourceType: 'TEACHER', resourceId: 't1', dayOfWeek: 1, startsAtMinute: 540, endsAtMinute: 585 }];
    const result = generateWeeklySchedule(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]!.dayOfWeek).toBe(1);
    expect(result.entries[0]!.periodSlotId).not.toBe('p1');
  });

  it('prevents two assignments from occupying the same teacher or room time', () => {
    const input = base();
    input.requirements = [
      { teachingAssignmentId: 'a1', teacherId: 't1', theoryPeriodsPerWeek: 1, practicalPeriodsPerWeek: 0, practicalSessionLength: 1, requiredLabId: null },
      { teachingAssignmentId: 'a2', teacherId: 't1', theoryPeriodsPerWeek: 1, practicalPeriodsPerWeek: 0, practicalSessionLength: 1, requiredLabId: null },
    ];
    const result = generateWeeklySchedule(input);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      expect(result.code).toBe('NO_VALID_ALLOCATION');
    } else {
      const slots = result.entries.map(entry => `${entry.dayOfWeek}:${entry.periodSlotId}`);
      expect(new Set(slots).size).toBe(slots.length);
      expect(result.entries).toHaveLength(2);
    }
  });

  it('returns a bounded-search failure rather than running indefinitely', () => {
    const input = base();
    input.maxSearchNodes = 1;
    const result = generateWeeklySchedule(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('SEARCH_LIMIT');
  });
});
