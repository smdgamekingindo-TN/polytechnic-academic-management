import { prisma } from '../db/prisma.js';

export async function listPracticalBatches(collegeId: string, sectionId?: string) {
  return prisma.practicalBatch.findMany({
    where: { collegeId, ...(sectionId ? { sectionId } : {}) },
    orderBy: [{ createdAt: 'desc' }],
  });
}

export async function createPracticalBatch(input: {
  collegeId: string;
  sectionId: string;
  subjectId: string;
  teacherId: string;
  roomId: string;
  name: string;
  studentIds: string[];
  requiredEquipment?: string[];
  dayOfWeek?: number | null;
  startsAtMinute?: number | null;
  endsAtMinute?: number | null;
}) {
  const [section, subject, teacher, room] = await Promise.all([
    prisma.section.findFirst({ where: { id: input.sectionId, branch: { collegeId: input.collegeId } }, select: { id: true } }),
    prisma.subject.findFirst({ where: { id: input.subjectId, branch: { collegeId: input.collegeId } }, select: { id: true } }),
    prisma.teacher.findFirst({ where: { id: input.teacherId, collegeId: input.collegeId }, select: { id: true } }),
    prisma.room.findFirst({ where: { id: input.roomId, collegeId: input.collegeId, isActive: true }, select: { id: true, capacity: true, equipment: true, type: true } }),
  ]);
  if (!section || !subject || !teacher || !room) {
    return { kind: 'INVALID_REFERENCE' as const };
  }
  if (input.studentIds.length > room.capacity) {
    return { kind: 'CAPACITY_EXCEEDED' as const, capacity: room.capacity };
  }
  if (input.requiredEquipment && input.requiredEquipment.length > 0) {
    const available = new Set(room.equipment.map((e) => e.toLowerCase()));
    const missing = input.requiredEquipment.filter((req) => !available.has(req.toLowerCase()));
    if (missing.length > 0) {
      return { kind: 'EQUIPMENT_MISSING' as const, missing };
    }
  }
  if (input.dayOfWeek && input.startsAtMinute != null && input.endsAtMinute != null) {
    const conflicts = await prisma.practicalBatch.findMany({
      where: {
        collegeId: input.collegeId,
        dayOfWeek: input.dayOfWeek,
        OR: [{ roomId: input.roomId }, { teacherId: input.teacherId }],
      },
    });
    const overlap = conflicts.find(
      (b) =>
        b.startsAtMinute != null &&
        b.endsAtMinute != null &&
        b.startsAtMinute < input.endsAtMinute! &&
        input.startsAtMinute! < b.endsAtMinute,
    );
    if (overlap) {
      return { kind: 'SCHEDULE_CONFLICT' as const, conflictBatchId: overlap.id };
    }
  }

  const batch = await prisma.practicalBatch.create({
    data: {
      collegeId: input.collegeId,
      sectionId: input.sectionId,
      subjectId: input.subjectId,
      teacherId: input.teacherId,
      roomId: input.roomId,
      name: input.name,
      studentIds: [...new Set(input.studentIds)],
      dayOfWeek: input.dayOfWeek ?? null,
      startsAtMinute: input.startsAtMinute ?? null,
      endsAtMinute: input.endsAtMinute ?? null,
    },
  });
  return { kind: 'OK' as const, batch };
}

export async function deletePracticalBatch(collegeId: string, batchId: string) {
  const res = await prisma.practicalBatch.deleteMany({ where: { id: batchId, collegeId } });
  return res.count === 1;
}

export async function listExamSessions(collegeId: string) {
  return prisma.examSession.findMany({
    where: { collegeId },
    orderBy: [{ examDate: 'asc' }, { startsAtMinute: 'asc' }],
    include: { allocations: true },
  });
}

export async function createExamSession(input: {
  collegeId: string;
  title: string;
  examDate: Date;
  startsAtMinute: number;
  endsAtMinute: number;
}) {
  return prisma.examSession.create({
    data: {
      collegeId: input.collegeId,
      title: input.title,
      examDate: input.examDate,
      startsAtMinute: input.startsAtMinute,
      endsAtMinute: input.endsAtMinute,
    },
    include: { allocations: true },
  });
}

export async function deleteExamSession(collegeId: string, sessionId: string) {
  const res = await prisma.examSession.deleteMany({ where: { id: sessionId, collegeId } });
  return res.count === 1;
}

export async function allocateExamRoom(input: {
  collegeId: string;
  examSessionId: string;
  roomId: string;
  invigilatorTeacherId?: string | null;
  studentIds: string[];
}) {
  const session = await prisma.examSession.findFirst({
    where: { id: input.examSessionId, collegeId: input.collegeId },
    include: { allocations: true },
  });
  if (!session) return { kind: 'SESSION_NOT_FOUND' as const };

  const room = await prisma.room.findFirst({
    where: { id: input.roomId, collegeId: input.collegeId, isActive: true },
    select: { id: true, capacity: true },
  });
  if (!room) return { kind: 'ROOM_NOT_FOUND' as const };

  const uniqueStudents = [...new Set(input.studentIds)];
  if (uniqueStudents.length > room.capacity) {
    return { kind: 'CAPACITY_EXCEEDED' as const, capacity: room.capacity };
  }

  const assignedElsewhere = new Set<string>();
  for (const alloc of session.allocations) {
    if (alloc.roomId === input.roomId) continue;
    for (const sid of alloc.studentIds) assignedElsewhere.add(sid);
  }
  const duplicateStudents = uniqueStudents.filter((sid) => assignedElsewhere.has(sid));
  if (duplicateStudents.length > 0) {
    return { kind: 'STUDENT_ALREADY_ALLOCATED' as const, studentIds: duplicateStudents };
  }

  const allocation = await prisma.examRoomAllocation.upsert({
    where: { examSessionId_roomId: { examSessionId: session.id, roomId: room.id } },
    create: {
      examSessionId: session.id,
      roomId: room.id,
      invigilatorTeacherId: input.invigilatorTeacherId ?? null,
      studentIds: uniqueStudents,
    },
    update: {
      invigilatorTeacherId: input.invigilatorTeacherId ?? null,
      studentIds: uniqueStudents,
    },
  });
  return { kind: 'OK' as const, allocation };
}

export async function getExamSeatingExport(collegeId: string, examSessionId: string) {
  const session = await prisma.examSession.findFirst({
    where: { id: examSessionId, collegeId },
    include: { allocations: true },
  });
  if (!session) return null;

  const roomIds = session.allocations.map((a) => a.roomId);
  const allStudentIds = session.allocations.flatMap((a) => a.studentIds);
  const [rooms, students] = await Promise.all([
    prisma.room.findMany({ where: { id: { in: roomIds } }, select: { id: true, code: true, name: true } }),
    prisma.student.findMany({ where: { id: { in: allStudentIds } }, select: { id: true, pin: true, fullName: true } }),
  ]);
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const studentMap = new Map(students.map((s) => [s.id, s]));

  const rows: Array<{ roomCode: string; roomName: string; pin: string; fullName: string }> = [];
  for (const alloc of session.allocations) {
    const room = roomMap.get(alloc.roomId);
    for (const sid of alloc.studentIds) {
      const stu = studentMap.get(sid);
      if (room && stu) {
        rows.push({
          roomCode: room.code,
          roomName: room.name,
          pin: stu.pin,
          fullName: stu.fullName,
        });
      }
    }
  }
  return { session, rows };
}
