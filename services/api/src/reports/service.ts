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

export async function getStudentAttendanceHistory(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  teacherId?: string | null;
  studentId: string;
  threshold: number;
}) {
  const student = await prisma.student.findFirst({
    where: {
      id: input.studentId,
      collegeId: input.collegeId,
      ...(input.role !== 'ADMIN' || input.teacherId
        ? {
            enrollments: {
              some: {
                section: {
                  ...(input.role === 'HOD' ? { branchId: { in: input.branchIds } } : {}),
                  ...(input.role === 'TEACHER'
                    ? { teachingAssignments: { some: { teacherId: input.teacherId ?? '__no_teacher__' } } }
                    : {}),
                },
              },
            },
          }
        : {}),
    },
    select: { id: true, pin: true, fullName: true },
  });
  if (!student) return null;

  const records = await prisma.attendanceRecord.findMany({
    where: {
      studentId: student.id,
      attendanceSession: { teachingAssignment: scopeWhere(input) },
    },
    orderBy: { attendanceSession: { attendanceDate: 'desc' } },
    select: {
      id: true,
      status: true,
      attendanceSession: {
        select: {
          id: true,
          attendanceDate: true,
          teachingAssignment: {
            select: {
              id: true,
              subject: { select: { id: true, code: true, name: true } },
            },
          },
        },
      },
    },
  });

  const bySubject = new Map<
    string,
    { subjectId: string; code: string; name: string; conducted: number; present: number; absent: number }
  >();
  for (const record of records) {
    const subject = record.attendanceSession.teachingAssignment.subject;
    const current = bySubject.get(subject.id) ?? {
      subjectId: subject.id,
      code: subject.code,
      name: subject.name,
      conducted: 0,
      present: 0,
      absent: 0,
    };
    current.conducted += 1;
    if (record.status === 'PRESENT') current.present += 1;
    else current.absent += 1;
    bySubject.set(subject.id, current);
  }

  const subjects = [...bySubject.values()].map((item) => {
    const pct = item.conducted === 0 ? 0 : Math.round((item.present / item.conducted) * 10000) / 100;
    return {
      ...item,
      attendancePercentage: pct,
      isShortage: item.conducted > 0 && pct < input.threshold,
    };
  });

  const totalConducted = records.length;
  const totalPresent = records.filter((r) => r.status === 'PRESENT').length;
  const overallPercentage =
    totalConducted === 0 ? 0 : Math.round((totalPresent / totalConducted) * 10000) / 100;

  return {
    student,
    threshold: input.threshold,
    totalConducted,
    totalPresent,
    totalAbsent: totalConducted - totalPresent,
    overallPercentage,
    isShortage: totalConducted > 0 && overallPercentage < input.threshold,
    subjects,
    recentRecords: records.slice(0, 50).map((r) => ({
      recordId: r.id,
      sessionId: r.attendanceSession.id,
      attendanceDate: r.attendanceSession.attendanceDate,
      status: r.status,
      subjectCode: r.attendanceSession.teachingAssignment.subject.code,
      subjectName: r.attendanceSession.teachingAssignment.subject.name,
    })),
  };
}

export async function getSubjectAttendanceSummary(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  teacherId?: string | null;
  teachingAssignmentId: string;
  threshold: number;
}) {
  const assignment = await prisma.teachingAssignment.findFirst({
    where: { id: input.teachingAssignmentId, ...scopeWhere(input) },
    select: {
      id: true,
      sectionId: true,
      subject: { select: { id: true, code: true, name: true, type: true } },
      section: {
        select: {
          id: true,
          name: true,
          yearOfStudy: true,
          branch: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });
  if (!assignment) return null;

  const [enrollments, sessions] = await Promise.all([
    prisma.enrollment.findMany({
      where: { sectionId: assignment.sectionId },
      orderBy: { student: { fullName: 'asc' } },
      select: { student: { select: { id: true, pin: true, fullName: true } } },
    }),
    prisma.attendanceSession.findMany({
      where: { teachingAssignmentId: assignment.id },
      orderBy: { attendanceDate: 'asc' },
      select: {
        id: true,
        attendanceDate: true,
        records: { select: { studentId: true, status: true } },
      },
    }),
  ]);

  const byStudent = new Map<string, { conducted: number; present: number; absent: number }>();
  const byMonth = new Map<string, { month: string; sessions: number; present: number; total: number }>();

  for (const session of sessions) {
    const monthKey = session.attendanceDate.toISOString().slice(0, 7);
    const monthEntry = byMonth.get(monthKey) ?? { month: monthKey, sessions: 0, present: 0, total: 0 };
    monthEntry.sessions += 1;

    for (const record of session.records) {
      monthEntry.total += 1;
      if (record.status === 'PRESENT') monthEntry.present += 1;

      const stat = byStudent.get(record.studentId) ?? { conducted: 0, present: 0, absent: 0 };
      stat.conducted += 1;
      if (record.status === 'PRESENT') stat.present += 1;
      else stat.absent += 1;
      byStudent.set(record.studentId, stat);
    }
    byMonth.set(monthKey, monthEntry);
  }

  const students: AttendanceReportRow[] = enrollments.map(({ student }) => {
    const stat = byStudent.get(student.id) ?? { conducted: 0, present: 0, absent: 0 };
    const pct = stat.conducted === 0 ? 0 : Math.round((stat.present / stat.conducted) * 10000) / 100;
    return {
      studentId: student.id,
      pin: student.pin,
      fullName: student.fullName,
      conductedSessions: stat.conducted,
      presentSessions: stat.present,
      absentSessions: stat.absent,
      attendancePercentage: pct,
      isShortage: stat.conducted > 0 && pct < input.threshold,
    };
  });

  const monthly = [...byMonth.values()].map((m) => ({
    month: m.month,
    sessions: m.sessions,
    attendancePercentage: m.total === 0 ? 0 : Math.round((m.present / m.total) * 10000) / 100,
  }));

  return {
    assignment,
    threshold: input.threshold,
    totalSessions: sessions.length,
    shortageCount: students.filter((s) => s.isShortage).length,
    monthly,
    students,
  };
}

export async function getSubjectMarksReport(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  teacherId?: string | null;
  teachingAssignmentId: string;
}) {
  const assignment = await prisma.teachingAssignment.findFirst({
    where: { id: input.teachingAssignmentId, ...scopeWhere(input) },
    select: {
      id: true,
      sectionId: true,
      subject: { select: { id: true, code: true, name: true, type: true } },
      section: {
        select: {
          id: true,
          name: true,
          yearOfStudy: true,
          branch: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });
  if (!assignment) return null;

  const [enrollments, assessments] = await Promise.all([
    prisma.enrollment.findMany({
      where: { sectionId: assignment.sectionId },
      orderBy: { student: { fullName: 'asc' } },
      select: { student: { select: { id: true, pin: true, fullName: true } } },
    }),
    prisma.assessment.findMany({
      where: { teachingAssignmentId: assignment.id },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        title: true,
        category: true,
        maxMarks: true,
        status: true,
        entries: { select: { studentId: true, marks: true } },
      },
    }),
  ]);

  const assessmentSummaries = assessments.map((assessment) => {
    const marksList = assessment.entries.map((e) => Number(e.marks));
    const maxMarks = Number(assessment.maxMarks);
    const sum = marksList.reduce((acc, v) => acc + v, 0);
    return {
      assessmentId: assessment.id,
      title: assessment.title,
      category: assessment.category,
      maxMarks,
      status: assessment.status,
      enteredCount: marksList.length,
      missingCount: Math.max(0, enrollments.length - marksList.length),
      averageMarks: marksList.length === 0 ? 0 : Math.round((sum / marksList.length) * 100) / 100,
    };
  });

  const students = enrollments.map(({ student }) => {
    let obtained = 0;
    let maximum = 0;
    let missingCount = 0;
    const scores = assessments.map((assessment) => {
      const entry = assessment.entries.find((e) => e.studentId === student.id);
      const max = Number(assessment.maxMarks);
      maximum += max;
      if (!entry) {
        missingCount += 1;
        return { assessmentId: assessment.id, title: assessment.title, marks: null, maxMarks: max };
      }
      const val = Number(entry.marks);
      obtained += val;
      return { assessmentId: assessment.id, title: assessment.title, marks: val, maxMarks: max };
    });
    return {
      studentId: student.id,
      pin: student.pin,
      fullName: student.fullName,
      totalObtained: obtained,
      totalMaximum: maximum,
      percentage: maximum === 0 ? 0 : Math.round((obtained / maximum) * 10000) / 100,
      missingCount,
      scores,
    };
  });

  return { assignment, assessments: assessmentSummaries, students };
}

export async function getStudentMarksReport(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  teacherId?: string | null;
  studentId: string;
}) {
  const student = await prisma.student.findFirst({
    where: { id: input.studentId, collegeId: input.collegeId },
    select: { id: true, pin: true, fullName: true },
  });
  if (!student) return null;

  const entries = await prisma.markEntry.findMany({
    where: {
      studentId: student.id,
      assessment: { teachingAssignment: scopeWhere(input) },
    },
    orderBy: { assessment: { createdAt: 'desc' } },
    select: {
      id: true,
      marks: true,
      assessment: {
        select: {
          id: true,
          title: true,
          category: true,
          maxMarks: true,
          status: true,
          assessmentDate: true,
          teachingAssignment: {
            select: {
              subject: { select: { id: true, code: true, name: true } },
            },
          },
        },
      },
    },
  });

  return {
    student,
    entries: entries.map((e) => ({
      assessmentId: e.assessment.id,
      title: e.assessment.title,
      category: e.assessment.category,
      status: e.assessment.status,
      assessmentDate: e.assessment.assessmentDate,
      subjectCode: e.assessment.teachingAssignment.subject.code,
      subjectName: e.assessment.teachingAssignment.subject.name,
      marks: Number(e.marks),
      maxMarks: Number(e.assessment.maxMarks),
    })),
  };
}

export async function getFacultyWorkloadReport(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  teacherId?: string | null;
}) {
  const teachers = await prisma.teacher.findMany({
    where: {
      collegeId: input.collegeId,
      ...(input.role === 'TEACHER' ? { id: input.teacherId ?? '__no_teacher__' } : {}),
    },
    orderBy: [{ fullName: 'asc' }],
    select: {
      id: true,
      teacherCode: true,
      fullName: true,
      assignments: {
        where: input.role === 'HOD' ? { section: { branchId: { in: input.branchIds } } } : {},
        select: {
          id: true,
          subject: { select: { code: true, name: true, type: true } },
          section: { select: { name: true, branch: { select: { code: true } } } },
          timetableRequirement: {
            select: { theoryPeriodsPerWeek: true, practicalPeriodsPerWeek: true },
          },
        },
      },
    },
  });

  return {
    teachers: teachers.map((t) => {
      let theoryPeriods = 0;
      let practicalPeriods = 0;
      for (const a of t.assignments) {
        theoryPeriods += a.timetableRequirement?.theoryPeriodsPerWeek ?? 0;
        practicalPeriods += a.timetableRequirement?.practicalPeriodsPerWeek ?? 0;
      }
      return {
        teacherId: t.id,
        teacherCode: t.teacherCode,
        fullName: t.fullName,
        assignmentCount: t.assignments.length,
        theoryPeriodsPerWeek: theoryPeriods,
        practicalPeriodsPerWeek: practicalPeriods,
        totalPeriodsPerWeek: theoryPeriods + practicalPeriods,
      };
    }),
  };
}

export async function getSemesterSummaryReport(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  semesterId: string;
}) {
  const sections = await prisma.section.findMany({
    where: {
      semesterId: input.semesterId,
      branch: {
        collegeId: input.collegeId,
        ...(input.role === 'HOD' ? { id: { in: input.branchIds } } : {}),
      },
    },
    orderBy: [{ branch: { code: 'asc' } }, { yearOfStudy: 'asc' }, { name: 'asc' }],
    select: {
      id: true,
      name: true,
      yearOfStudy: true,
      branch: { select: { code: true, name: true } },
      _count: {
        select: { enrollments: true, teachingAssignments: true },
      },
    },
  });

  return {
    semesterId: input.semesterId,
    sections: sections.map((s) => ({
      sectionId: s.id,
      branchCode: s.branch.code,
      branchName: s.branch.name,
      yearOfStudy: s.yearOfStudy,
      sectionName: s.name,
      studentCount: s._count.enrollments,
      assignmentCount: s._count.teachingAssignments,
    })),
  };
}

export async function getCoAttainmentReport(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  teacherId?: string | null;
  teachingAssignmentId: string;
}) {
  const assignment = await prisma.teachingAssignment.findFirst({
    where: { id: input.teachingAssignmentId, ...scopeWhere(input) },
    select: {
      id: true,
      subject: { select: { id: true, code: true, name: true } },
      section: {
        select: {
          id: true,
          name: true,
          yearOfStudy: true,
          branch: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });
  if (!assignment) return null;

  const questions = await prisma.assessmentQuestion.findMany({
    where: {
      courseOutcomeId: { not: null },
      assessment: { teachingAssignmentId: assignment.id },
    },
    select: {
      id: true,
      maxMarks: true,
      courseOutcome: { select: { id: true, code: true, description: true } },
      entries: { select: { marks: true } },
    },
  });

  const byOutcome = new Map<
    string,
    {
      courseOutcomeId: string;
      code: string;
      description: string;
      questionCount: number;
      entryCount: number;
      obtainedTotal: number;
      maxMarksTotal: number;
    }
  >();

  for (const q of questions) {
    if (!q.courseOutcome || q.entries.length === 0) continue;
    const co = q.courseOutcome;
    const current = byOutcome.get(co.id) ?? {
      courseOutcomeId: co.id,
      code: co.code,
      description: co.description,
      questionCount: 0,
      entryCount: 0,
      obtainedTotal: 0,
      maxMarksTotal: 0,
    };
    const qMax = Number(q.maxMarks);
    current.questionCount += 1;
    current.entryCount += q.entries.length;
    current.maxMarksTotal += qMax * q.entries.length;
    current.obtainedTotal += q.entries.reduce((acc, e) => acc + Number(e.marks), 0);
    byOutcome.set(co.id, current);
  }

  const outcomes = [...byOutcome.values()]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((item) => ({
      ...item,
      attainmentPercentage:
        item.maxMarksTotal === 0
          ? 0
          : Math.round((item.obtainedTotal / item.maxMarksTotal) * 10000) / 100,
    }));

  return {
    assignment,
    hasQuestionMarks: outcomes.length > 0,
    outcomes,
  };
}
