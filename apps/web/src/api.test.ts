import { afterEach, describe, expect, it, vi } from 'vitest';
import { signIn, signOut, listBranches, listSections, listTimetables, getTimetable } from './api';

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
