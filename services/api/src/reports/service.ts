import { prisma } from '../db/prisma.js';

type Role = 'ADMIN' | 'HOD' | 'TEACHER';

function scopeWhere(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  teacherId?: string | null;
}) {
  return {
    section: {
      branch: { collegeId: input.collegeId },
      ...(input.role === 'HOD' ? { branchId: { in: input.branchIds } } : {}),
    },
    ...(input.role === 'TEACHER'
      ? { teacherId: input.teacherId ?? '__no_teacher__' }
      : {}),
  };
}

export type AttendanceReportRow = {
  studentId: string;
  pin: string;
  fullName: string;
  conductedSessions: number;
  presentSessions: number;
  absentSessions: number;
  attendancePercentage: number;
  isShortage: boolean;
};

export async function getSectionAttendanceSummary(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  teacherId?: string | null;
  sectionId: string;
  threshold: number;
}) {
  const section = await prisma.section.findFirst({
    where: {
      id: input.sectionId,
      branch: {
        collegeId: input.collegeId,
        ...(input.role === 'HOD' ? { id: { in: input.branchIds } } : {}),
      },
      ...(input.role === 'TEACHER'
        ? { teachingAssignments: { some: { teacherId: input.teacherId ?? '__no_teacher__' } } }
        : {}),
    },
    select: {
      id: true,
      name: true,
      yearOfStudy: true,
      branch: { select: { id: true, code: true, name: true } },
    },
  });

  if (!section) return null;

  const [enrollments, sessions] = await Promise.all([
    prisma.enrollment.findMany({
      where: { sectionId: section.id },
      orderBy: { student: { fullName: 'asc' } },
      select: {
        student: { select: { id: true, pin: true, fullName: true } },
      },
    }),
    prisma.attendanceSession.findMany({
      where: {
        teachingAssignment: {
          ...scopeWhere(input),
          sectionId: section.id,
        },
      },
      select: {
        id: true,
        records: { select: { studentId: true, status: true } },
      },
    }),
  ]);

  const statsByStudent = new Map<string, { conducted: number; present: number; absent: number }>();
  for (const session of sessions) {
    for (const record of session.records) {
      const current = statsByStudent.get(record.studentId) ?? {
        conducted: 0,
        present: 0,
        absent: 0,
      };
      current.conducted += 1;
      if (record.status === 'PRESENT') current.present += 1;
      else current.absent += 1;
      statsByStudent.set(record.studentId, current);
    }
  }

  const students: AttendanceReportRow[] = enrollments.map(({ student }) => {
    const stat = statsByStudent.get(student.id) ?? {
      conducted: 0,
      present: 0,
      absent: 0,
    };
    const percentage =
      stat.conducted === 0
        ? 0
        : Math.round((stat.present / stat.conducted) * 10000) / 100;
    return {
      studentId: student.id,
      pin: student.pin,
      fullName: student.fullName,
      conductedSessions: stat.conducted,
      presentSessions: stat.present,
      absentSessions: stat.absent,
      attendancePercentage: percentage,
      isShortage: stat.conducted > 0 && percentage < input.threshold,
    };
  });

  return {
    section,
    threshold: input.threshold,
    totalSessions: sessions.length,
    totalStudents: students.length,
    shortageCount: students.filter((row) => row.isShortage).length,
    students,
  };
}
