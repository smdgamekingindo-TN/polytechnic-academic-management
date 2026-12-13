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
  maxSearchNodes?: number;
};

export type GeneratorResult =
  | { ok: true; entries: GeneratedEntry[]; searchNodes: number }
  | { ok: false; code: 'INVALID_REQUIREMENTS' | 'INSUFFICIENT_CAPACITY' | 'NO_VALID_ALLOCATION' | 'SEARCH_LIMIT'; message: string; teachingAssignmentIds: string[]; searchNodes: number };

type Session = {
  teachingAssignmentId: string;
  teacherId: string;
  sessionType: SessionType;
  length: number;
  requiredLabId: string | null;
  requiredEquipment: string[];
};

type Placement = {
  dayOfWeek: number;
  slots: SchedulingSlot[];
  room: SchedulingRoom;
};

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number) {
  return aStart < bEnd && aEnd > bStart;
}

function contiguous(slots: SchedulingSlot[]) {
  for (let i = 1; i < slots.length; i++) {
    if (slots[i]!.sequence !== slots[i - 1]!.sequence + 1
      || slots[i]!.startsAtMinute !== slots[i - 1]!.endsAtMinute) return false;
  }
  return true;
}

export function generateWeeklySchedule(input: GeneratorInput): GeneratorResult {
  const maxNodes = input.maxSearchNodes ?? 100_000;
  const workingDays = [...new Set(input.workingDays)].sort((a, b) => a - b);
  const slots = input.slots.filter(slot => slot.type === 'PERIOD').sort((a, b) => a.sequence - b.sequence);
  const rooms = [...input.rooms].sort((a, b) => a.id.localeCompare(b.id));
  const assignments = new Set<string>();

  for (const req of input.requirements) {
    if (assignments.has(req.teachingAssignmentId)
      || req.theoryPeriodsPerWeek < 0
      || req.practicalPeriodsPerWeek < 0
      || !Number.isInteger(req.theoryPeriodsPerWeek)
      || !Number.isInteger(req.practicalPeriodsPerWeek)
      || !Number.isInteger(req.practicalSessionLength)
      || req.practicalSessionLength < 1
      || (req.practicalPeriodsPerWeek > 0 && req.practicalPeriodsPerWeek % req.practicalSessionLength !== 0)
      || (req.practicalPeriodsPerWeek === 0 && req.practicalSessionLength < 1)) {
      return { ok: false, code: 'INVALID_REQUIREMENTS', message: 'Requirements contain duplicate assignments, invalid counts, or practical totals that cannot form complete sessions.', teachingAssignmentIds: [req.teachingAssignmentId], searchNodes: 0 };
    }
    assignments.add(req.teachingAssignmentId);
    if (req.theoryPeriodsPerWeek > 0 && !rooms.some(room => room.type === 'CLASSROOM' && room.capacity >= input.sectionEnrollmentCount)) {
      return { ok: false, code: 'INSUFFICIENT_CAPACITY', message: 'No classroom can hold the section enrollment.', teachingAssignmentIds: [req.teachingAssignmentId], searchNodes: 0 };
    }
    if (req.practicalPeriodsPerWeek > 0 && !rooms.some(room =>
      room.type === 'LABORATORY'
      && room.capacity >= input.sectionEnrollmentCount
      && (!req.requiredLabId || room.id === req.requiredLabId)
      && (req.requiredEquipment ?? []).every(item => room.equipment.includes(item)))) {
      return { ok: false, code: 'INSUFFICIENT_CAPACITY', message: 'No eligible laboratory satisfies capacity, required lab and equipment constraints.', teachingAssignmentIds: [req.teachingAssignmentId], searchNodes: 0 };
    }
  }

  const sessions: Session[] = [];
  for (const req of input.requirements) {
    for (let i = 0; i < req.theoryPeriodsPerWeek; i++) sessions.push({
      teachingAssignmentId: req.teachingAssignmentId, teacherId: req.teacherId,
      sessionType: 'THEORY', length: 1, requiredLabId: null, requiredEquipment: [],
    });
    for (let i = 0; i < req.practicalPeriodsPerWeek / req.practicalSessionLength; i++) sessions.push({
      teachingAssignmentId: req.teachingAssignmentId, teacherId: req.teacherId,
      sessionType: 'PRACTICAL', length: req.practicalSessionLength,
      requiredLabId: req.requiredLabId, requiredEquipment: req.requiredEquipment ?? [],
    });
  }

  const candidates = (session: Session): Placement[] => {
    const eligibleRooms = rooms.filter(room =>
      room.type === (session.sessionType === 'THEORY' ? 'CLASSROOM' : 'LABORATORY')
      && room.capacity >= input.sectionEnrollmentCount
      && (!session.requiredLabId || room.id === session.requiredLabId)
      && session.requiredEquipment.every(item => room.equipment.includes(item)));
    const placements: Placement[] = [];
    for (const day of workingDays) {
      for (let start = 0; start <= slots.length - session.length; start++) {
        const block = slots.slice(start, start + session.length);
        if (block.length !== session.length || !contiguous(block)) continue;
        const first = block[0]!;
        const last = block[block.length - 1]!;
        const blocked = input.unavailability.some(item =>
          item.dayOfWeek === day
          && ((item.resourceType === 'SECTION' && item.resourceId === input.sectionId) || (item.resourceType === 'TEACHER' && item.resourceId === session.teacherId))
          && overlaps(item.startsAtMinute, item.endsAtMinute, first.startsAtMinute, last.endsAtMinute));
        if (blocked) continue;
        for (const room of eligibleRooms) {
          const roomBlocked = input.unavailability.some(item =>
            item.resourceType === 'ROOM' && item.resourceId === room.id && item.dayOfWeek === day
            && overlaps(item.startsAtMinute, item.endsAtMinute, first.startsAtMinute, last.endsAtMinute));
          if (!roomBlocked) placements.push({ dayOfWeek: day, slots: block, room });
        }
      }
    }
    return placements;
  };

  const options = sessions.map(session => ({ session, placements: candidates(session) }));
  const impossible = options.filter(item => item.placements.length === 0);
  if (impossible.length) return {
    ok: false, code: 'NO_VALID_ALLOCATION',
    message: 'At least one required session has no candidate placement after applying day, slot, room, capacity, equipment and recurring availability constraints.',
    teachingAssignmentIds: [...new Set(impossible.map(item => item.session.teachingAssignmentId))], searchNodes: 0,
  };
  options.sort((a, b) => a.placements.length - b.placements.length
    || b.session.length - a.session.length
    || a.session.teachingAssignmentId.localeCompare(b.session.teachingAssignmentId)
    || a.session.sessionType.localeCompare(b.session.sessionType));

  const occupiedSection = new Set<string>();
  const occupiedTeacher: Array<{ teacherId: string; day: number; start: number; end: number }> = [];
  const occupiedRoom: Array<{ roomId: string; day: number; start: number; end: number }> = [];
  for (const entry of input.existingEntries ?? []) {
    occupiedTeacher.push({ teacherId: entry.teacherId, day: entry.dayOfWeek, start: entry.startsAtMinute, end: entry.endsAtMinute });
    occupiedRoom.push({ roomId: entry.roomId, day: entry.dayOfWeek, start: entry.startsAtMinute, end: entry.endsAtMinute });
  }
  const chosen: GeneratedEntry[] = [];
  let searchNodes = 0;
  let limitReached = false;

  const place = (index: number): boolean => {
    if (index === options.length) return true;
    if (++searchNodes > maxNodes) { limitReached = true; return false; }
    const { session, placements } = options[index]!;
    for (const candidate of placements) {
      const start = candidate.slots[0]!.startsAtMinute;
      const end = candidate.slots[candidate.slots.length - 1]!.endsAtMinute;
      const sectionConflict = candidate.slots.some(slot => occupiedSection.has(`${candidate.dayOfWeek}:${slot.id}`));
      const teacherConflict = occupiedTeacher.some(item => item.teacherId === session.teacherId && item.day === candidate.dayOfWeek && overlaps(item.start, item.end, start, end));
      const roomConflict = occupiedRoom.some(item => item.roomId === candidate.room.id && item.day === candidate.dayOfWeek && overlaps(item.start, item.end, start, end));
      if (sectionConflict || teacherConflict || roomConflict) continue;

      for (const slot of candidate.slots) occupiedSection.add(`${candidate.dayOfWeek}:${slot.id}`);
      occupiedTeacher.push({ teacherId: session.teacherId, day: candidate.dayOfWeek, start, end });
      occupiedRoom.push({ roomId: candidate.room.id, day: candidate.dayOfWeek, start, end });
      for (const slot of candidate.slots) chosen.push({
        dayOfWeek: candidate.dayOfWeek, periodSlotId: slot.id,
        teachingAssignmentId: session.teachingAssignmentId, teacherId: session.teacherId,
        roomId: candidate.room.id, sessionType: session.sessionType,
      });

      if (place(index + 1)) return true;

      chosen.splice(chosen.length - candidate.slots.length, candidate.slots.length);
      occupiedTeacher.pop();
      occupiedRoom.pop();
      for (const slot of candidate.slots) occupiedSection.delete(`${candidate.dayOfWeek}:${slot.id}`);
      if (limitReached) return false;
    }
    return false;
  };

  if (!place(0)) return {
    ok: false,
    code: limitReached ? 'SEARCH_LIMIT' : 'NO_VALID_ALLOCATION',
    message: limitReached ? 'The search-node limit was reached before a complete schedule was found.' : 'No complete schedule satisfies all section, teacher and room conflict constraints.',
    teachingAssignmentIds: [...new Set(options.map(item => item.session.teachingAssignmentId))],
    searchNodes,
  };
  return { ok: true, entries: chosen, searchNodes };
}
