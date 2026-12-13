import { describe, expect, it } from 'vitest';
import { buildAttendanceReportCsv } from './ReportsPanel';

describe('buildAttendanceReportCsv', () => {
  it('formats and escapes CSV rows accurately', () => {
    const csv = buildAttendanceReportCsv({
      section: { id: 's1', name: 'A', yearOfStudy: 1, branch: { id: 'b1', code: 'CM', name: 'Computer' } },
      threshold: 75,
      totalSessions: 4,
      totalStudents: 1,
      shortageCount: 1,
      students: [
        {
          studentId: 'st1',
          pin: '26001',
          fullName: 'Kumar, Asha',
          conductedSessions: 4,
          presentSessions: 2,
          absentSessions: 2,
          attendancePercentage: 50,
          isShortage: true,
        },
      ],
    });
    expect(csv).toContain('PIN,Student Name,Conducted,Present,Absent,Percentage,Status');
    expect(csv).toContain('26001,"Kumar, Asha",4,2,2,50.00%,Shortage');
  });
});
