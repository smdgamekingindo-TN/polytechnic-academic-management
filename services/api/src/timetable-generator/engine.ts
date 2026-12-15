export type SessionType = 'THEORY' | 'PRACTICAL';
export type RoomType = 'CLASSROOM' | 'LABORATORY';

export type SchedulingSlot = {
  id: string;
  sequence: number;
  startsAtMinute: number;
  endsAtMinute: number;
  type: 'PERIOD' | 'BREAK';
};

export type SchedulingRoom = {
  id: string;
  type: RoomType;
  capacity: number;
  equipment: string[];
};

export type SchedulingRequirement = {
  teachingAssignmentId: string;
  teacherId: string;
  theoryPeriodsPerWeek: number;
  practicalPeriodsPerWeek: number;
  practicalSessionLength: number;
  requiredLabId: string | null;
  requiredEquipment?: string[];
  preferredRoomId?: string | null;
  maxPeriodsPerDay?: number;
  maxPeriodsPerWeek?: number | null;
};

export type SchedulingUnavailability = {
  resourceType: 'TEACHER' | 'ROOM' | 'SECTION';
  resourceId: string;
  dayOfWeek: number;
  startsAtMinute: number;
  endsAtMinute: number;
};

export type ExistingScheduleEntry = {
  dayOfWeek: number;
  startsAtMinute: number;
  endsAtMinute: number;
  teacherId: string;
  roomId: string;
};

export type FixedTimetableEvent = {
  title?: string;
  dayOfWeek: number;
  startsAtMinute: number;
  endsAtMinute: number;
  sectionId?: string | null;
  teacherId?: string | null;
  roomId?: string | null;
};

export type LockedTimetableSession = {
  dayOfWeek: number;
  slotIds: string[];
  startsAtMinute: number;
  endsAtMinute: number;
  teachingAssignmentId: string;
  teacherId: string;
  roomId: string;
  sessionType: SessionType;
};

export type SoftPreferences = {
  spreadAcrossWeek?: number;
  balanceDailyLoad?: number;
  minimizeGaps?: number;
  avoidConsecutiveLimit?: number;
  avoidConsecutiveWeight?: number;
  preferAssignedRooms?: number;
  avoidEarlyLateSlots?: number;
};

export type GeneratedEntry = {
  dayOfWeek: number;
  periodSlotId: string;
  teachingAssignmentId: string;
  teacherId: string;
  roomId: string;
  sessionType: SessionType;
};

export type GeneratorInput = {
  sectionId: string;
  workingDays: number[];
  slots: SchedulingSlot[];
  rooms: SchedulingRoom[];
  sectionEnrollmentCount: number;
  requirements: SchedulingRequirement[];
  unavailability: SchedulingUnavailability[];
  existingEntries?: ExistingScheduleEntry[];
  fixedEvents?: FixedTimetableEvent[];
  lockedSessions?: LockedTimetableSession[];
  softPreferences?: SoftPreferences;
  maxSearchNodes?: number;
  timeLimitMs?: number;
};

export type GeneratorResult =
  | {
      ok: true;
      entries: GeneratedEntry[];
      searchNodes: number;
      softScore: number;
      softBreakdown: Record<string, number>;
      elapsedMs: number;
    }
  | {
      ok: false;
      code:
        | 'INVALID_REQUIREMENTS'
        | 'INSUFFICIENT_CAPACITY'
        | 'NO_VALID_ALLOCATION'
        | 'SEARCH_LIMIT';
      message: string;
      teachingAssignmentIds: string[];
      suggestions: string[];
      searchNodes: number;
      elapsedMs: number;
    };

type MeetingTask = {
  taskId: number;
  teachingAssignmentId: string;
  teacherId: string;
  sessionType: SessionType;
  sessionIndex: number;
  length: number;
  requiredLabId: string | null;
  preferredRoomId: string | null;
  requiredEquipment: string[];
  maxPeriodsPerDay: number;
  maxPeriodsPerWeek: number | null;
};

type CandidatePlacement = {
  dayOfWeek: number;
  dayIndex: number;
  slots: SchedulingSlot[];
  slotSequences: number[];
  startMinute: number;
  endMinute: number;
  room: SchedulingRoom;
};

type BusyInterval = { day: number; start: number; end: number };

const DEFAULT_MAX_NODES = 100_000;
const DEFAULT_TIME_LIMIT_MS = 6_000;
const DEFAULT_TEACHER_MAX_PER_DAY = 6;

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function overlapsAny(intervals: BusyInterval[], day: number, start: number, end: number): boolean {
  for (let i = 0; i < intervals.length; i++) {
    const item = intervals[i]!;
    if (item.day === day && overlaps(item.start, item.end, start, end)) {
      return true;
    }
  }
  return false;
}

/**
 * Return contiguous blocks of `sessionLength` teachable PERIOD slots with no breaks in between.
 * Ported from cms_timetable/scheduler.py:_consecutive_teachable_blocks.
 */
function consecutiveTeachableBlocks(
  allSlotsOrdered: SchedulingSlot[],
  sessionLength: number,
): SchedulingSlot[][] {
  const blocks: SchedulingSlot[][] = [];
  for (let idx = 0; idx <= allSlotsOrdered.length - sessionLength; idx++) {
    const window = allSlotsOrdered.slice(idx, idx + sessionLength);
    if (window.every((slot) => slot.type === 'PERIOD')) {
      blocks.push(window);
    }
  }
  return blocks;
}

function roomMatchesTask(
  room: SchedulingRoom,
  enrollmentCount: number,
  sessionType: SessionType,
  requiredLabId: string | null,
  requiredEquipment: string[],
): boolean {
  const expectedType: RoomType = sessionType === 'THEORY' ? 'CLASSROOM' : 'LABORATORY';
  if (room.type !== expectedType) return false;
  if (room.capacity < enrollmentCount) return false;
  if (sessionType === 'PRACTICAL' && requiredLabId && room.id !== requiredLabId) {
    return false;
  }
  if (requiredEquipment.length > 0) {
    const hasEquip = new Set(room.equipment.map((e) => e.trim().toLowerCase()).filter(Boolean));
    for (const reqItem of requiredEquipment) {
      const normalized = reqItem.trim().toLowerCase();
      if (normalized && !hasEquip.has(normalized)) return false;
    }
  }
  return true;
}

/**
 * Deterministic soft-preference scoring ported from cms_timetable/validator.py:score_soft_preferences.
 */
function scoreSchedule(
  entries: GeneratedEntry[],
  days: number[],
  teachableSlots: SchedulingSlot[],
  preferredRooms: Map<string, string | null>,
  prefs: Required<SoftPreferences>,
): { softScore: number; softBreakdown: Record<string, number> } {
  if (entries.length === 0) {
    return { softScore: 0, softBreakdown: {} };
  }

  const slotIdxById = new Map<string, number>();
  teachableSlots.forEach((s, idx) => slotIdxById.set(s.id, idx));

  const assignmentDays = new Map<string, Set<number>>();
  const assignmentCounts = new Map<string, number>();
  const sectionDaySlots = new Map<number, number[]>();
  const teacherDaySlots = new Map<string, number[]>();

  let roomMatches = 0;
  let earlyLatePenalties = 0;
  const maxIdx = teachableSlots.length - 1;

  for (const entry of entries) {
    const dayKey = entry.dayOfWeek;
    let daySet = assignmentDays.get(entry.teachingAssignmentId);
    if (!daySet) {
      daySet = new Set<number>();
      assignmentDays.set(entry.teachingAssignmentId, daySet);
    }
    daySet.add(dayKey);
    assignmentCounts.set(
      entry.teachingAssignmentId,
      (assignmentCounts.get(entry.teachingAssignmentId) ?? 0) + 1,
    );

    const prefRoom = preferredRooms.get(entry.teachingAssignmentId);
    if (prefRoom && entry.roomId === prefRoom) {
      roomMatches += 1;
    }

    const slotIdx = slotIdxById.get(entry.periodSlotId);
    if (slotIdx !== undefined) {
      const secArr = sectionDaySlots.get(dayKey) ?? [];
      secArr.push(slotIdx);
      sectionDaySlots.set(dayKey, secArr);

      const tKey = `${entry.teacherId}:${dayKey}`;
      const tArr = teacherDaySlots.get(tKey) ?? [];
      tArr.push(slotIdx);
      teacherDaySlots.set(tKey, tArr);

      if (teachableSlots.length > 1 && (slotIdx === 0 || slotIdx === maxIdx)) {
        earlyLatePenalties += 1;
      }
    }
  }

  let spreadScore = 0;
  for (const [assignmentId, count] of assignmentCounts.entries()) {
    const distinctDays = assignmentDays.get(assignmentId)?.size ?? 0;
    const ideal = days.length > 0 ? Math.min(count, days.length) : count;
    if (ideal > 0) {
      spreadScore += (distinctDays / ideal) * prefs.spreadAcrossWeek;
    }
  }

  let gapCount = 0;
  let consecutiveExcess = 0;
  const allDaySlotLists = [...sectionDaySlots.values(), ...teacherDaySlots.values()];
  for (const rawSlots of allDaySlotLists) {
    const ordered = [...new Set(rawSlots)].sort((a, b) => a - b);
    if (ordered.length <= 1) continue;
    const span = ordered[ordered.length - 1]! - ordered[0]! + 1;
    gapCount += Math.max(0, span - ordered.length);
    let run = 1;
    for (let i = 1; i < ordered.length; i++) {
      if (ordered[i] === ordered[i - 1]! + 1) {
        run += 1;
        if (run > prefs.avoidConsecutiveLimit) {
          consecutiveExcess += 1;
        }
      } else {
        run = 1;
      }
    }
  }

  let balancePenalty = 0;
  if (days.length > 0) {
    const counts = days.map((d) => sectionDaySlots.get(d)?.length ?? 0);
    const maxLoad = Math.max(...counts);
    const minLoad = Math.min(...counts);
    balancePenalty = maxLoad - minLoad;
  }

  const softBreakdown: Record<string, number> = {
    spread: Math.round(spreadScore * 100) / 100,
    roomPreference: Math.round(roomMatches * prefs.preferAssignedRooms * 100) / 100,
    gapPenalty: Math.round(-gapCount * prefs.minimizeGaps * 100) / 100,
    balancePenalty: Math.round(-balancePenalty * prefs.balanceDailyLoad * 100) / 100,
    consecutivePenalty: Math.round(-consecutiveExcess * prefs.avoidConsecutiveWeight * 100) / 100,
    earlyLatePenalty: Math.round(-earlyLatePenalties * prefs.avoidEarlyLateSlots * 100) / 100,
  };
  const softScore =
    Math.round(Object.values(softBreakdown).reduce((a, b) => a + b, 0) * 100) / 100;
  return { softScore, softBreakdown };
}

/**
 * Deterministic, explainable constraint-satisfaction timetable scheduler.
 * Ported from cms_timetable/scheduler.py + cms_timetable/validator.py.
 */
export function generateWeeklySchedule(input: GeneratorInput): GeneratorResult {
  const startMs = Date.now();
  const maxNodes = input.maxSearchNodes ?? DEFAULT_MAX_NODES;
  const timeLimitMs = input.timeLimitMs ?? DEFAULT_TIME_LIMIT_MS;
  const prefs: Required<SoftPreferences> = {
    spreadAcrossWeek: input.softPreferences?.spreadAcrossWeek ?? 3.0,
    balanceDailyLoad: input.softPreferences?.balanceDailyLoad ?? 2.0,
    minimizeGaps: input.softPreferences?.minimizeGaps ?? 2.0,
    avoidConsecutiveLimit: input.softPreferences?.avoidConsecutiveLimit ?? 2,
    avoidConsecutiveWeight: input.softPreferences?.avoidConsecutiveWeight ?? 1.5,
    preferAssignedRooms: input.softPreferences?.preferAssignedRooms ?? 1.5,
    avoidEarlyLateSlots: input.softPreferences?.avoidEarlyLateSlots ?? 0.5,
  };

  const workingDays = [...new Set(input.workingDays)].sort((a, b) => a - b);
  const allSlotsOrdered = [...input.slots].sort((a, b) => a.sequence - b.sequence);
  const teachableSlots = allSlotsOrdered.filter((s) => s.type === 'PERIOD');
  const teachableIndexById = new Map<string, number>();
  teachableSlots.forEach((s, idx) => teachableIndexById.set(s.id, idx));

  const rooms = [...input.rooms].sort((a, b) => a.id.localeCompare(b.id));
  const assignmentsSeen = new Set<string>();
  const preferredRoomByAssignment = new Map<string, string | null>();
  const elapsed = () => Math.max(0, Date.now() - startMs);

  for (const req of input.requirements) {
    if (
      assignmentsSeen.has(req.teachingAssignmentId) ||
      req.theoryPeriodsPerWeek < 0 ||
      req.practicalPeriodsPerWeek < 0 ||
      !Number.isInteger(req.theoryPeriodsPerWeek) ||
      !Number.isInteger(req.practicalPeriodsPerWeek) ||
      !Number.isInteger(req.practicalSessionLength) ||
      req.practicalSessionLength < 1 ||
      (req.practicalPeriodsPerWeek > 0 &&
        req.practicalPeriodsPerWeek % req.practicalSessionLength !== 0)
    ) {
      return {
        ok: false,
        code: 'INVALID_REQUIREMENTS',
        message:
          'Requirements contain duplicate assignments, invalid counts, or practical totals that cannot form complete sessions.',
        teachingAssignmentIds: [req.teachingAssignmentId],
        suggestions: ['Ensure weekly practical periods are divisible by the practical session length.'],
        searchNodes: 0,
        elapsedMs: elapsed(),
      };
    }
    assignmentsSeen.add(req.teachingAssignmentId);
    preferredRoomByAssignment.set(
      req.teachingAssignmentId,
      req.preferredRoomId ?? req.requiredLabId ?? null,
    );

    if (
      req.theoryPeriodsPerWeek > 0 &&
      !rooms.some((r) => roomMatchesTask(r, input.sectionEnrollmentCount, 'THEORY', null, []))
    ) {
      return {
        ok: false,
        code: 'INSUFFICIENT_CAPACITY',
        message: 'No classroom can hold the section enrollment.',
        teachingAssignmentIds: [req.teachingAssignmentId],
        suggestions: ['Add an active classroom with capacity >= section enrollment.'],
        searchNodes: 0,
        elapsedMs: elapsed(),
      };
    }

    if (
      req.practicalPeriodsPerWeek > 0 &&
      !rooms.some((r) =>
        roomMatchesTask(
          r,
          input.sectionEnrollmentCount,
          'PRACTICAL',
          req.requiredLabId,
          req.requiredEquipment ?? [],
        ),
      )
    ) {
      return {
        ok: false,
        code: 'INSUFFICIENT_CAPACITY',
        message:
          'No eligible laboratory satisfies capacity, required lab and equipment constraints.',
        teachingAssignmentIds: [req.teachingAssignmentId],
        suggestions: ['Check laboratory capacity, equipment tags, or required lab assignment.'],
        searchNodes: 0,
        elapsedMs: elapsed(),
      };
    }
  }

  // Track busy intervals and loads from existing published timetables, fixed events, and locked sessions
  const sectionBusy: BusyInterval[] = [];
  const teacherBusy = new Map<string, BusyInterval[]>();
  const roomBusy = new Map<string, BusyInterval[]>();
  const teacherDayLoad = new Map<string, number>();
  const teacherWeekLoad = new Map<string, number>();
  const sectionDayLoad = new Map<number, number>();
  const assignmentDayCount = new Map<string, number>();
  const lockedTheoryPeriods = new Map<string, number>();
  const lockedPracticalPeriods = new Map<string, number>();

  const addTeacherBusy = (teacherId: string, interval: BusyInterval) => {
    const arr = teacherBusy.get(teacherId) ?? [];
    arr.push(interval);
    teacherBusy.set(teacherId, arr);
  };
  const addRoomBusy = (roomId: string, interval: BusyInterval) => {
    const arr = roomBusy.get(roomId) ?? [];
    arr.push(interval);
    roomBusy.set(roomId, arr);
  };

  for (const entry of input.existingEntries ?? []) {
    const interval = { day: entry.dayOfWeek, start: entry.startsAtMinute, end: entry.endsAtMinute };
    addTeacherBusy(entry.teacherId, interval);
    addRoomBusy(entry.roomId, interval);
    teacherDayLoad.set(
      `${entry.teacherId}:${entry.dayOfWeek}`,
      (teacherDayLoad.get(`${entry.teacherId}:${entry.dayOfWeek}`) ?? 0) + 1,
    );
    teacherWeekLoad.set(entry.teacherId, (teacherWeekLoad.get(entry.teacherId) ?? 0) + 1);
  }

  for (const ev of input.fixedEvents ?? []) {
    const interval = { day: ev.dayOfWeek, start: ev.startsAtMinute, end: ev.endsAtMinute };
    if (!ev.sectionId || ev.sectionId === input.sectionId) {
      sectionBusy.push(interval);
    }
    if (ev.teacherId) addTeacherBusy(ev.teacherId, interval);
    if (ev.roomId) addRoomBusy(ev.roomId, interval);
  }

  const lockedEntries: GeneratedEntry[] = [];
  for (const ls of input.lockedSessions ?? []) {
    const interval = { day: ls.dayOfWeek, start: ls.startsAtMinute, end: ls.endsAtMinute };
    const pLen = Math.max(1, ls.slotIds.length);
    sectionBusy.push(interval);
    addTeacherBusy(ls.teacherId, interval);
    addRoomBusy(ls.roomId, interval);

    sectionDayLoad.set(ls.dayOfWeek, (sectionDayLoad.get(ls.dayOfWeek) ?? 0) + pLen);
    teacherDayLoad.set(
      `${ls.teacherId}:${ls.dayOfWeek}`,
      (teacherDayLoad.get(`${ls.teacherId}:${ls.dayOfWeek}`) ?? 0) + pLen,
    );
    teacherWeekLoad.set(ls.teacherId, (teacherWeekLoad.get(ls.teacherId) ?? 0) + pLen);
    assignmentDayCount.set(
      `${ls.teachingAssignmentId}:${ls.dayOfWeek}`,
      (assignmentDayCount.get(`${ls.teachingAssignmentId}:${ls.dayOfWeek}`) ?? 0) + 1,
    );

    if (ls.sessionType === 'THEORY') {
      lockedTheoryPeriods.set(
        ls.teachingAssignmentId,
        (lockedTheoryPeriods.get(ls.teachingAssignmentId) ?? 0) + pLen,
      );
    } else {
      lockedPracticalPeriods.set(
        ls.teachingAssignmentId,
        (lockedPracticalPeriods.get(ls.teachingAssignmentId) ?? 0) + pLen,
      );
    }

    for (const slotId of ls.slotIds) {
      lockedEntries.push({
        dayOfWeek: ls.dayOfWeek,
        periodSlotId: slotId,
        teachingAssignmentId: ls.teachingAssignmentId,
        teacherId: ls.teacherId,
        roomId: ls.roomId,
        sessionType: ls.sessionType,
      });
    }
  }

  // Build remaining tasks after subtracting locked sessions
  const tasks: MeetingTask[] = [];
  let nextTaskId = 0;
  for (const req of input.requirements) {
    const maxPerDay = req.maxPeriodsPerDay ?? DEFAULT_TEACHER_MAX_PER_DAY;
    const maxPerWeek = req.maxPeriodsPerWeek ?? null;

    const remTheory = Math.max(
      0,
      req.theoryPeriodsPerWeek - (lockedTheoryPeriods.get(req.teachingAssignmentId) ?? 0),
    );
    for (let i = 0; i < remTheory; i++) {
      tasks.push({
        taskId: nextTaskId++,
        teachingAssignmentId: req.teachingAssignmentId,
        teacherId: req.teacherId,
        sessionType: 'THEORY',
        sessionIndex: i,
        length: 1,
        requiredLabId: null,
        preferredRoomId: req.preferredRoomId ?? null,
        requiredEquipment: [],
        maxPeriodsPerDay: maxPerDay,
        maxPeriodsPerWeek: maxPerWeek,
      });
    }

    const remPractical = Math.max(
      0,
      req.practicalPeriodsPerWeek - (lockedPracticalPeriods.get(req.teachingAssignmentId) ?? 0),
    );
    if (remPractical > 0 && remPractical % req.practicalSessionLength !== 0) {
      return {
        ok: false,
        code: 'INVALID_REQUIREMENTS',
        message:
          'Remaining practical periods after locked sessions are not divisible by practical session length.',
        teachingAssignmentIds: [req.teachingAssignmentId],
        suggestions: ['Adjust locked sessions or practical session length.'],
        searchNodes: 0,
        elapsedMs: elapsed(),
      };
    }
    const numPracticalSessions = remPractical / req.practicalSessionLength;
    for (let i = 0; i < numPracticalSessions; i++) {
      tasks.push({
        taskId: nextTaskId++,
        teachingAssignmentId: req.teachingAssignmentId,
        teacherId: req.teacherId,
        sessionType: 'PRACTICAL',
        sessionIndex: i,
        length: req.practicalSessionLength,
        requiredLabId: req.requiredLabId,
        preferredRoomId: req.preferredRoomId ?? req.requiredLabId,
        requiredEquipment: req.requiredEquipment ?? [],
        maxPeriodsPerDay: maxPerDay,
        maxPeriodsPerWeek: maxPerWeek,
      });
    }
  }

  if (tasks.length === 0) {
    const { softScore, softBreakdown } = scoreSchedule(
      lockedEntries,
      workingDays,
      teachableSlots,
      preferredRoomByAssignment,
      prefs,
    );
    return {
      ok: true,
      entries: lockedEntries,
      searchNodes: 0,
      softScore,
      softBreakdown,
      elapsedMs: elapsed(),
    };
  }

  // Precompute contiguous teachable blocks per session length (break periods are excluded)
  const blocksByLength = new Map<number, SchedulingSlot[][]>();
  for (const task of tasks) {
    if (!blocksByLength.has(task.length)) {
      blocksByLength.set(task.length, consecutiveTeachableBlocks(allSlotsOrdered, task.length));
    }
  }

  // Index unavailability by resource for O(1) lookup
  const sectionUnavail = input.unavailability.filter(
    (u) => u.resourceType === 'SECTION' && u.resourceId === input.sectionId,
  );
  const teacherUnavail = new Map<string, SchedulingUnavailability[]>();
  const roomUnavail = new Map<string, SchedulingUnavailability[]>();
  for (const u of input.unavailability) {
    if (u.resourceType === 'TEACHER') {
      const arr = teacherUnavail.get(u.resourceId) ?? [];
      arr.push(u);
      teacherUnavail.set(u.resourceId, arr);
    } else if (u.resourceType === 'ROOM') {
      const arr = roomUnavail.get(u.resourceId) ?? [];
      arr.push(u);
      roomUnavail.set(u.resourceId, arr);
    }
  }

  // Precompute static candidate placements for each task
  const candidatesByTask = new Map<number, CandidatePlacement[]>();
  for (const task of tasks) {
    const eligibleRooms = rooms.filter((room) =>
      roomMatchesTask(
        room,
        input.sectionEnrollmentCount,
        task.sessionType,
        task.requiredLabId,
        task.requiredEquipment,
      ),
    );
    const blocks = blocksByLength.get(task.length) ?? [];
    const tUnavail = teacherUnavail.get(task.teacherId) ?? [];
    const cands: CandidatePlacement[] = [];

    for (let dayIndex = 0; dayIndex < workingDays.length; dayIndex++) {
      const dayOfWeek = workingDays[dayIndex]!;
      for (const block of blocks) {
        const startMinute = block[0]!.startsAtMinute;
        const endMinute = block[block.length - 1]!.endsAtMinute;

        if (overlapsAny(sectionBusy, dayOfWeek, startMinute, endMinute)) continue;
        if (
          sectionUnavail.some(
            (u) => u.dayOfWeek === dayOfWeek && overlaps(u.startsAtMinute, u.endsAtMinute, startMinute, endMinute),
          )
        ) {
          continue;
        }
        if (
          overlapsAny(teacherBusy.get(task.teacherId) ?? [], dayOfWeek, startMinute, endMinute)
        ) {
          continue;
        }
        if (
          tUnavail.some(
            (u) => u.dayOfWeek === dayOfWeek && overlaps(u.startsAtMinute, u.endsAtMinute, startMinute, endMinute),
          )
        ) {
          continue;
        }

        for (const room of eligibleRooms) {
          if (overlapsAny(roomBusy.get(room.id) ?? [], dayOfWeek, startMinute, endMinute)) continue;
          const rUnavail = roomUnavail.get(room.id) ?? [];
          if (
            rUnavail.some(
              (u) => u.dayOfWeek === dayOfWeek && overlaps(u.startsAtMinute, u.endsAtMinute, startMinute, endMinute),
            )
          ) {
            continue;
          }
          cands.push({
            dayOfWeek,
            dayIndex,
            slots: block,
            slotSequences: block.map((s) => s.sequence),
            startMinute,
            endMinute,
            room,
          });
        }
      }
    }

    if (cands.length === 0) {
      return {
        ok: false,
        code: 'NO_VALID_ALLOCATION',
        message:
          'At least one required session has no candidate placement after applying day, slot, room, capacity, equipment, and optional unavailability constraints.',
        teachingAssignmentIds: [task.teachingAssignmentId],
        suggestions: [
          'Check room capacity/equipment, break times, fixed events, or optional teacher/room unavailability windows.',
        ],
        searchNodes: 0,
        elapsedMs: elapsed(),
      };
    }
    candidatesByTask.set(task.taskId, cands);
  }

  const isCandidateValidNow = (task: MeetingTask, cand: CandidatePlacement): boolean => {
    if (overlapsAny(sectionBusy, cand.dayOfWeek, cand.startMinute, cand.endMinute)) return false;
    if (overlapsAny(teacherBusy.get(task.teacherId) ?? [], cand.dayOfWeek, cand.startMinute, cand.endMinute)) {
      return false;
    }
    if (overlapsAny(roomBusy.get(cand.room.id) ?? [], cand.dayOfWeek, cand.startMinute, cand.endMinute)) {
      return false;
    }
    const dayLoad = teacherDayLoad.get(`${task.teacherId}:${cand.dayOfWeek}`) ?? 0;
    if (dayLoad + task.length > task.maxPeriodsPerDay) return false;
    if (task.maxPeriodsPerWeek !== null) {
      const weekLoad = teacherWeekLoad.get(task.teacherId) ?? 0;
      if (weekLoad + task.length > task.maxPeriodsPerWeek) return false;
    }
    return true;
  };

  const maxTeachableIdx = teachableSlots.length - 1;
  const candidatePriorityScore = (task: MeetingTask, cand: CandidatePlacement): number[] => {
    const sameDaySubj = assignmentDayCount.get(`${task.teachingAssignmentId}:${cand.dayOfWeek}`) ?? 0;
    const secLoad = sectionDayLoad.get(cand.dayOfWeek) ?? 0;
    const roomMiss =
      task.preferredRoomId && cand.room.id === task.preferredRoomId ? 0 : 1;
    let earlyLate = 0;
    if (teachableSlots.length > 1) {
      for (const s of cand.slots) {
        const idx = teachableIndexById.get(s.id) ?? -1;
        if (idx === 0 || idx === maxTeachableIdx) earlyLate += 1;
      }
    }
    return [
      sameDaySubj,
      roomMiss,
      secLoad,
      earlyLate,
      cand.slotSequences[0] ?? 0,
      cand.dayIndex,
    ];
  };

  const compareTuple = (a: number[], b: number[]): number => {
    for (let i = 0; i < a.length; i++) {
      if (a[i]! !== b[i]!) return a[i]! - b[i]!;
    }
    return 0;
  };

  const unassigned = new Set<number>(tasks.map((t) => t.taskId));
  const taskById = new Map<number, MeetingTask>(tasks.map((t) => [t.taskId, t]));
  const placed = new Map<number, CandidatePlacement>();
  let deepestUnscheduled = new Set<number>(unassigned);
  let searchNodes = 0;
  let limitReached = false;

  const backtrack = (): boolean => {
    if (unassigned.size === 0) return true;
    if (unassigned.size < deepestUnscheduled.size) {
      deepestUnscheduled = new Set(unassigned);
    }
    if (searchNodes >= maxNodes || elapsed() >= timeLimitMs) {
      limitReached = true;
      return false;
    }

    // MRV: pick task with fewest currently valid candidates, breaking ties by longest session length
    let bestTask: MeetingTask | null = null;
    let bestCands: CandidatePlacement[] = [];
    for (const tid of unassigned) {
      const task = taskById.get(tid)!;
      const valid = (candidatesByTask.get(tid) ?? []).filter((c) => isCandidateValidNow(task, c));
      if (valid.length === 0) return false;
      if (
        bestTask === null ||
        valid.length < bestCands.length ||
        (valid.length === bestCands.length && task.length > bestTask.length)
      ) {
        bestTask = task;
        bestCands = valid;
      }
    }

    if (!bestTask) return false;
    bestCands.sort((a, b) => {
      const cmp = compareTuple(
        candidatePriorityScore(bestTask!, a),
        candidatePriorityScore(bestTask!, b),
      );
      if (cmp !== 0) return cmp;
      return a.room.id.localeCompare(b.room.id);
    });

    unassigned.delete(bestTask.taskId);
    for (const cand of bestCands) {
      if (searchNodes >= maxNodes || elapsed() >= timeLimitMs) {
        limitReached = true;
        break;
      }
      searchNodes += 1;

      const interval: BusyInterval = {
        day: cand.dayOfWeek,
        start: cand.startMinute,
        end: cand.endMinute,
      };
      sectionBusy.push(interval);
      addTeacherBusy(bestTask.teacherId, interval);
      addRoomBusy(cand.room.id, interval);

      const tDayKey = `${bestTask.teacherId}:${cand.dayOfWeek}`;
      teacherDayLoad.set(tDayKey, (teacherDayLoad.get(tDayKey) ?? 0) + bestTask.length);
      teacherWeekLoad.set(
        bestTask.teacherId,
        (teacherWeekLoad.get(bestTask.teacherId) ?? 0) + bestTask.length,
      );
      sectionDayLoad.set(
        cand.dayOfWeek,
        (sectionDayLoad.get(cand.dayOfWeek) ?? 0) + bestTask.length,
      );
      const aDayKey = `${bestTask.teachingAssignmentId}:${cand.dayOfWeek}`;
      assignmentDayCount.set(aDayKey, (assignmentDayCount.get(aDayKey) ?? 0) + 1);
      placed.set(bestTask.taskId, cand);

      if (backtrack()) return true;

      placed.delete(bestTask.taskId);
      assignmentDayCount.set(aDayKey, (assignmentDayCount.get(aDayKey) ?? 1) - 1);
      sectionDayLoad.set(
        cand.dayOfWeek,
        (sectionDayLoad.get(cand.dayOfWeek) ?? bestTask.length) - bestTask.length,
      );
      teacherWeekLoad.set(
        bestTask.teacherId,
        (teacherWeekLoad.get(bestTask.teacherId) ?? bestTask.length) - bestTask.length,
      );
      teacherDayLoad.set(tDayKey, (teacherDayLoad.get(tDayKey) ?? bestTask.length) - bestTask.length);
      roomBusy.get(cand.room.id)?.pop();
      teacherBusy.get(bestTask.teacherId)?.pop();
      sectionBusy.pop();

      if (limitReached) break;
    }

    unassigned.add(bestTask.taskId);
    return false;
  };

  const solved = backtrack();
  const totalElapsedMs = elapsed();

  if (!solved) {
    const unschedIds = [
      ...new Set(
        [...deepestUnscheduled].map((tid) => taskById.get(tid)!.teachingAssignmentId),
      ),
    ];
    return {
      ok: false,
      code: limitReached ? 'SEARCH_LIMIT' : 'NO_VALID_ALLOCATION',
      message: limitReached
        ? `Search limit reached (${searchNodes} nodes, ${totalElapsedMs}ms) before finding a complete schedule.`
        : 'No complete schedule satisfies all section, teacher, room, and workload constraints.',
      teachingAssignmentIds: unschedIds,
      suggestions: [
        'Check teacher daily/weekly load limits, room capacity/availability, or reduce weekly periods.',
      ],
      searchNodes,
      elapsedMs: totalElapsedMs,
    };
  }

  const generatedEntries: GeneratedEntry[] = [...lockedEntries];
  for (const [tid, cand] of [...placed.entries()].sort((a, b) => a[0] - b[0])) {
    const task = taskById.get(tid)!;
    for (const slot of cand.slots) {
      generatedEntries.push({
        dayOfWeek: cand.dayOfWeek,
        periodSlotId: slot.id,
        teachingAssignmentId: task.teachingAssignmentId,
        teacherId: task.teacherId,
        roomId: cand.room.id,
        sessionType: task.sessionType,
      });
    }
  }

  const { softScore, softBreakdown } = scoreSchedule(
    generatedEntries,
    workingDays,
    teachableSlots,
    preferredRoomByAssignment,
    prefs,
  );

  return {
    ok: true,
    entries: generatedEntries,
    searchNodes,
    softScore,
    softBreakdown,
    elapsedMs: totalElapsedMs,
  };
}
