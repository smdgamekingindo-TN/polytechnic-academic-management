import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    section: { findFirst: vi.fn() },
    enrollment: { findMany: vi.fn() },
    attendanceSession: { findMany: vi.fn() },
  },
}));

vi.mock('../db/prisma.js', () => ({ prisma: prismaMock }));

import { getSectionAttendanceSummary } from './service.js';

describe('getSectionAttendanceSummary', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reconciles conducted, present, absent, percentage, and shortage counts', async () => {
    prismaMock.section.findFirst.mockResolvedValue({
      id: 'sec-1',
      name: 'A',
      yearOfStudy: 1,
      branch: { id: 'br-1', code: 'CM', name: 'Computer' },
    });
    prismaMock.enrollment.findMany.mockResolvedValue([
      { student: { id: 's1', pin: '26001', fullName: 'Asha' } },
      { student: { id: 's2', pin: '26002', fullName: 'Bala' } },
    ]);
    prismaMock.attendanceSession.findMany.mockResolvedValue([
      {
        id: 'sess-1',
        records: [
          { studentId: 's1', status: 'PRESENT' },
          { studentId: 's2', status: 'ABSENT' },
        ],
      },
      {
        id: 'sess-2',
        records: [
          { studentId: 's1', status: 'PRESENT' },
          { studentId: 's2', status: 'PRESENT' },
        ],
      },
      {
        id: 'sess-3',
        records: [
          { studentId: 's1', status: 'PRESENT' },
          { studentId: 's2', status: 'ABSENT' },
        ],
      },
      {
        id: 'sess-4',
        records: [
          { studentId: 's1', status: 'PRESENT' },
          { studentId: 's2', status: 'PRESENT' },
        ],
      },
    ]);

    const report = await getSectionAttendanceSummary({
      collegeId: 'col-1',
      role: 'ADMIN',
      branchIds: ['br-1'],
      sectionId: 'sec-1',
      threshold: 75,
    });

    expect(report).not.toBeNull();
    expect(report?.totalSessions).toBe(4);
    expect(report?.shortageCount).toBe(1);
    expect(report?.students).toEqual([
      {
        studentId: 's1',
        pin: '26001',
        fullName: 'Asha',
        conductedSessions: 4,
        presentSessions: 4,
        absentSessions: 0,
        attendancePercentage: 100,
        isShortage: false,
      },
      {
        studentId: 's2',
        pin: '26002',
        fullName: 'Bala',
        conductedSessions: 4,
        presentSessions: 2,
        absentSessions: 2,
        attendancePercentage: 50,
        isShortage: true,
      },
    ]);
  });
});
