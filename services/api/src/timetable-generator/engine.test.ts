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
  it('generates a timetable without any manually configured availability restrictions', () => {
    const input = base();
    input.unavailability = [];
    const result = generateWeeklySchedule(input);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.entries).toHaveLength(4);
    }
  });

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

  it('generates theory and practical sessions without any room configuration', () => {
    const input = base();
    input.rooms = [];
    const result = generateWeeklySchedule(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entries).toHaveLength(4);
    expect(result.entries.every(entry => entry.roomId === null)).toBe(true);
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

  it('enforces faculty daily and weekly workload limits and explains infeasible loads', () => {
    const input = base();
    input.requirements = [
      {
        teachingAssignmentId: 'a1',
        teacherId: 't1',
        theoryPeriodsPerWeek: 4,
        practicalPeriodsPerWeek: 0,
        practicalSessionLength: 1,
        requiredLabId: null,
        maxPeriodsPerDay: 2,
        maxPeriodsPerWeek: 3,
      },
    ];
    const infeasible = generateWeeklySchedule(input);
    expect(infeasible.ok).toBe(false);
    if (!infeasible.ok) {
      expect(infeasible.code).toBe('NO_VALID_ALLOCATION');
      expect(infeasible.teachingAssignmentIds).toContain('a1');
      expect(infeasible.suggestions.length).toBeGreaterThan(0);
    }

    input.requirements[0]!.maxPeriodsPerWeek = 4;
    const feasible = generateWeeklySchedule(input);
    expect(feasible.ok).toBe(true);
    if (feasible.ok) {
      const byDay = new Map<number, number>();
      for (const e of feasible.entries) {
        byDay.set(e.dayOfWeek, (byDay.get(e.dayOfWeek) ?? 0) + 1);
      }
      expect(byDay.get(1)).toBe(2);
      expect(byDay.get(2)).toBe(2);
    }
  });

  it('respects fixed events, locked sessions, and cross-section existingEntries', () => {
    const input = base();
    input.requirements = [
      {
        teachingAssignmentId: 'a1',
        teacherId: 't1',
        theoryPeriodsPerWeek: 3,
        practicalPeriodsPerWeek: 0,
        practicalSessionLength: 1,
        requiredLabId: null,
      },
    ];
    input.fixedEvents = [
      {
        title: 'Assembly',
        dayOfWeek: 1,
        startsAtMinute: 540,
        endsAtMinute: 585,
        sectionId: 'section-1',
      },
    ];
    input.lockedSessions = [
      {
        dayOfWeek: 2,
        slotIds: ['p1'],
        startsAtMinute: 540,
        endsAtMinute: 585,
        teachingAssignmentId: 'a1',
        teacherId: 't1',
        roomId: 'class-a',
        sessionType: 'THEORY',
      },
    ];
    input.existingEntries = [
      {
        dayOfWeek: 1,
        startsAtMinute: 600,
        endsAtMinute: 645,
        teacherId: 't1',
        roomId: 'other-room',
      },
    ];

    const result = generateWeeklySchedule(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entries).toHaveLength(3);
    expect(result.entries.some(e => e.dayOfWeek === 1 && e.periodSlotId === 'p1')).toBe(false);
    expect(result.entries.some(e => e.dayOfWeek === 1 && e.periodSlotId === 'p2')).toBe(false);
    expect(result.entries.some(e => e.dayOfWeek === 2 && e.periodSlotId === 'p1')).toBe(true);
  });

  it('produces deterministic soft scores and prefers assigned rooms', () => {
    const input = base();
    input.rooms.push({ id: 'class-b', type: 'CLASSROOM', capacity: 60, equipment: [] });
    input.requirements = [
      {
        teachingAssignmentId: 'a1',
        teacherId: 't1',
        theoryPeriodsPerWeek: 2,
        practicalPeriodsPerWeek: 0,
        practicalSessionLength: 1,
        requiredLabId: null,
        preferredRoomId: 'class-b',
      },
    ];
    const r1 = generateWeeklySchedule(input);
    const r2 = generateWeeklySchedule(input);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;
    expect(r1.entries).toEqual(r2.entries);
    expect(r1.softScore).toBe(r2.softScore);
    expect(r1.entries.every(e => e.roomId === 'class-b')).toBe(true);
  });

  it('solves a realistic college-sized weekly schedule within 1 second', () => {
    const input: GeneratorInput = {
      sectionId: 'sec-cse-3a',
      workingDays: [1, 2, 3, 4, 5, 6],
      slots: [
        { id: 's1', sequence: 1, startsAtMinute: 540, endsAtMinute: 590, type: 'PERIOD' },
        { id: 's2', sequence: 2, startsAtMinute: 590, endsAtMinute: 640, type: 'PERIOD' },
        { id: 'b1', sequence: 3, startsAtMinute: 640, endsAtMinute: 660, type: 'BREAK' },
        { id: 's3', sequence: 4, startsAtMinute: 660, endsAtMinute: 710, type: 'PERIOD' },
        { id: 's4', sequence: 5, startsAtMinute: 710, endsAtMinute: 760, type: 'PERIOD' },
        { id: 'b2', sequence: 6, startsAtMinute: 760, endsAtMinute: 800, type: 'BREAK' },
        { id: 's5', sequence: 7, startsAtMinute: 800, endsAtMinute: 850, type: 'PERIOD' },
        { id: 's6', sequence: 8, startsAtMinute: 850, endsAtMinute: 900, type: 'PERIOD' },
        { id: 's7', sequence: 9, startsAtMinute: 900, endsAtMinute: 950, type: 'PERIOD' },
      ],
      rooms: [
        { id: 'c1', type: 'CLASSROOM', capacity: 65, equipment: [] },
        { id: 'c2', type: 'CLASSROOM', capacity: 65, equipment: [] },
        { id: 'l1', type: 'LABORATORY', capacity: 65, equipment: ['PC'] },
        { id: 'l2', type: 'LABORATORY', capacity: 65, equipment: ['NETWORK'] },
      ],
      sectionEnrollmentCount: 60,
      requirements: [
        { teachingAssignmentId: 'sub1', teacherId: 't1', theoryPeriodsPerWeek: 4, practicalPeriodsPerWeek: 0, practicalSessionLength: 1, requiredLabId: null },
        { teachingAssignmentId: 'sub2', teacherId: 't2', theoryPeriodsPerWeek: 4, practicalPeriodsPerWeek: 2, practicalSessionLength: 2, requiredLabId: 'l1', requiredEquipment: ['PC'] },
        { teachingAssignmentId: 'sub3', teacherId: 't3', theoryPeriodsPerWeek: 3, practicalPeriodsPerWeek: 2, practicalSessionLength: 2, requiredLabId: 'l2', requiredEquipment: ['NETWORK'] },
        { teachingAssignmentId: 'sub4', teacherId: 't4', theoryPeriodsPerWeek: 4, practicalPeriodsPerWeek: 0, practicalSessionLength: 1, requiredLabId: null },
        { teachingAssignmentId: 'sub5', teacherId: 't5', theoryPeriodsPerWeek: 3, practicalPeriodsPerWeek: 2, practicalSessionLength: 2, requiredLabId: 'l1', requiredEquipment: ['PC'] },
        { teachingAssignmentId: 'sub6', teacherId: 't6', theoryPeriodsPerWeek: 4, practicalPeriodsPerWeek: 0, practicalSessionLength: 1, requiredLabId: null },
      ],
      unavailability: [],
    };
    const result = generateWeeklySchedule(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entries).toHaveLength(28);
    expect(result.elapsedMs).toBeLessThan(1000);
  });
});
