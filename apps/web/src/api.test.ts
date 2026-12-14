import { afterEach, describe, expect, it, vi } from 'vitest';
import { signIn, signOut, configureAuthSessionHandler, listBranches, listSections, listTimetables, getTimetable, createTimetableDraft, generateTimetable, transitionTimetable, createBranch, listTeachingAssignments, listSectionStudents, listAttendanceSessions, createAttendanceSession, correctAttendanceRecord, listAssessments, getAssessment, createAssessment, saveAssessmentMarks, finalizeAssessment, type AuthSession } from './api';

afterEach(() => vi.unstubAllGlobals());

describe('PAMS authentication client', () => {
  it('sends credentials to the API and returns the issued session', async () => {
    const session = {
      user: { id: 'user-1', email: 'admin@college.test', fullName: 'College Admin', role: 'ADMIN', collegeId: 'college-1', teacherId: null, branchIds: [] },
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z',
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(session), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(signIn('admin@college.test', 'correct-password')).resolves.toEqual(session);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@college.test', password: 'correct-password' }),
    });
  });

  it('surfaces the API error for invalid credentials', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' },
    }), { status: 401 })));

    await expect(signIn('wrong@college.test', 'wrong-password')).rejects.toThrow('Email or password is incorrect.');
  });

  it('revokes the refresh session on sign out', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await signOut('refresh-token');
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: 'refresh-token' }),
    });
  });
});


describe('authenticated timetable client', () => {
  it('loads branches with the access token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ branches: [{ id: 'branch-1', name: 'Computer', code: 'CM' }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(listBranches('access-token')).resolves.toEqual([{ id: 'branch-1', name: 'Computer', code: 'CM' }]);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/branches', { headers: { Authorization: 'Bearer access-token' } });
  });

  it('loads sections, timetable versions and full timetable detail from scoped endpoints', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sections: [{ id: 'section-1' }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ timetables: [{ id: 'timetable-1', status: 'PUBLISHED' }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ timetable: { id: 'timetable-1', weeklySchedule: { workingDays: [1, 2, 3, 4, 5], periodSlots: [] }, entries: [] } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(listSections('token', 'branch-1')).resolves.toEqual([{ id: 'section-1' }]);
    await expect(listTimetables('token', 'section-1')).resolves.toEqual([{ id: 'timetable-1', status: 'PUBLISHED' }]);
    await expect(getTimetable('token', 'timetable-1')).resolves.toMatchObject({ id: 'timetable-1', weeklySchedule: { workingDays: [1, 2, 3, 4, 5] } });
    expect(fetchMock.mock.calls.map(call => call[0])).toEqual([
      '/api/v1/branches/branch-1/sections',
      '/api/v1/sections/section-1/timetables',
      '/api/v1/timetables/timetable-1',
    ]);
    expect(fetchMock.mock.calls.every(call => (call[1] as RequestInit).headers && ((call[1] as RequestInit).headers as Record<string, string>).Authorization === 'Bearer token')).toBe(true);
  });
});


describe('authenticated attendance client', () => {
  it('loads teaching assignments, enrolled students and attendance sessions in section scope', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ assignments: [{ id: 'assignment-1' }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ students: [
        { id: 'student-1', pin: '26001', fullName: 'Student One', enrollments: [{ sectionId: 'section-1' }] },
        { id: 'student-2', pin: '26002', fullName: 'Student Two', enrollments: [{ sectionId: 'section-2' }] },
      ] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessions: [{ id: 'session-1' }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(listTeachingAssignments('token', 'section-1')).resolves.toEqual([{ id: 'assignment-1' }]);
    await expect(listSectionStudents('token', 'section-1')).resolves.toEqual([{ id: 'student-1', pin: '26001', fullName: 'Student One' }]);
    await expect(listAttendanceSessions('token', 'section-1')).resolves.toEqual([{ id: 'session-1' }]);
    expect(fetchMock.mock.calls.map(call => call[0])).toEqual([
      '/api/v1/teaching-assignments?sectionId=section-1',
      '/api/v1/students?sectionId=section-1',
      '/api/v1/attendance-sessions?sectionId=section-1',
    ]);
  });

  it('creates attendance and submits audited corrections with bearer authentication', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessionId: 'session-1' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'updated' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const payload = { teachingAssignmentId: 'assignment-1', attendanceDate: '2026-12-13', records: [{ studentId: 'student-1', status: 'PRESENT' as const }] };

    await expect(createAttendanceSession('token', payload)).resolves.toEqual({ sessionId: 'session-1' });
    await expect(correctAttendanceRecord('token', 'record-1', 'ABSENT', 'Verified by teacher')).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0]).toEqual(['/api/v1/attendance-sessions', {
      method: 'POST', headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    }]);
    expect(fetchMock.mock.calls[1]).toEqual(['/api/v1/attendance-records/record-1', {
      method: 'PATCH', headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'ABSENT', reason: 'Verified by teacher' }),
    }]);
  });

  it('refreshes an expired access token once on 401 and retries the request', async () => {
    let current: AuthSession = {
      user: { id: 'user-1', email: 'admin@college.test', fullName: 'Admin', role: 'ADMIN', collegeId: 'college-1', teacherId: null, branchIds: ['b1'] },
      accessToken: 'expired-token',
      refreshToken: 'refresh-1',
      refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z',
    };
    const refreshed: AuthSession = { ...current, accessToken: 'fresh-token', refreshToken: 'refresh-2' };
    const onSessionRefreshed = vi.fn((next: AuthSession) => { current = next; });
    const onSessionExpired = vi.fn();
    configureAuthSessionHandler({ getSession: () => current, onSessionRefreshed, onSessionExpired });

    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'INVALID_ACCESS_TOKEN', message: 'Expired' } }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(refreshed), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ branches: [{ id: 'b1', name: 'Computer', code: 'CM' }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    try {
      await expect(listBranches('expired-token')).resolves.toEqual([{ id: 'b1', name: 'Computer', code: 'CM' }]);
      expect(onSessionRefreshed).toHaveBeenCalledWith(refreshed);
      expect(onSessionExpired).not.toHaveBeenCalled();
    } finally {
      configureAuthSessionHandler(null);
    }
  });

  it('calls onSessionExpired when refresh fails on 401', async () => {
    const current: AuthSession = {
      user: { id: 'user-1', email: 'admin@college.test', fullName: 'Admin', role: 'ADMIN', collegeId: 'college-1', teacherId: null, branchIds: ['b1'] },
      accessToken: 'expired-token',
      refreshToken: 'bad-refresh',
      refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z',
    };
    const onSessionExpired = vi.fn();
    configureAuthSessionHandler({ getSession: () => current, onSessionRefreshed: vi.fn(), onSessionExpired });

    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'INVALID_ACCESS_TOKEN', message: 'Expired' } }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'INVALID_REFRESH_TOKEN', message: 'Revoked' } }), { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);

    try {
      await expect(listBranches('expired-token')).rejects.toThrow('Revoked');
      expect(onSessionExpired).toHaveBeenCalledTimes(1);
    } finally {
      configureAuthSessionHandler(null);
    }
  });
});


describe('college setup and timetable actions client', () => {
  it('supports timetable draft, generation, lifecycle transitions, and branch creation', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ timetable: { id: 'tt-1', version: 2, status: 'DRAFT' } }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ entryCount: 18, searchNodes: 42 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ timetable: { id: 'tt-1', version: 2, status: 'PUBLISHED' } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ branch: { id: 'b-1', code: 'CM', name: 'Computer' } }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(createTimetableDraft('token', 'sec-1')).resolves.toMatchObject({ id: 'tt-1', status: 'DRAFT' });
    await expect(generateTimetable('token', 'tt-1')).resolves.toEqual({ entryCount: 18, searchNodes: 42 });
    await expect(transitionTimetable('token', 'tt-1', 'PUBLISH')).resolves.toMatchObject({ status: 'PUBLISHED' });
    await expect(createBranch('token', { code: 'CM', name: 'Computer' })).resolves.toMatchObject({ code: 'CM' });
  });
});


describe('marks assessment API client', () => {
  it('lists, reads, creates, saves and finalizes assessments with authenticated requests', async () => {
    const assessment = { id: 'assessment-1', title: 'Mid 1', category: 'INTERNAL', maxMarks: 20, status: 'DRAFT', entries: [] };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ assessments: [assessment] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ assessment }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ assessment }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ saved: 1 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ assessment: { id: 'assessment-1', status: 'FINALIZED' } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(listAssessments('token', 'assignment-1')).resolves.toEqual([assessment]);
    await expect(getAssessment('token', 'assessment-1')).resolves.toEqual(assessment);
    await expect(createAssessment('token', 'assignment-1', {
      title: 'Mid 1', category: 'INTERNAL', maxMarks: 20,
    })).resolves.toEqual(assessment);
    await expect(saveAssessmentMarks('token', 'assessment-1', [{ studentId: 'student-1', marks: 18 }])).resolves.toBeUndefined();
    await expect(finalizeAssessment('token', 'assessment-1')).resolves.toBeUndefined();

    expect(fetchMock.mock.calls.map(call => call[0])).toEqual([
      '/api/v1/teaching-assignments/assignment-1/assessments',
      '/api/v1/assessments/assessment-1',
      '/api/v1/teaching-assignments/assignment-1/assessments',
      '/api/v1/assessments/assessment-1/marks',
      '/api/v1/assessments/assessment-1/finalize',
    ]);
    expect(fetchMock.mock.calls.every(call => (call[1] as RequestInit).headers &&
      ((call[1] as RequestInit).headers as Record<string, string>).Authorization === 'Bearer token')).toBe(true);
    expect((fetchMock.mock.calls[3][1] as RequestInit).method).toBe('PUT');
    expect((fetchMock.mock.calls[4][1] as RequestInit).method).toBe('POST');
  });
});
