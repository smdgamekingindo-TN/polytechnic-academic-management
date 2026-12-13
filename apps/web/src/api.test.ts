import { afterEach, describe, expect, it, vi } from 'vitest';
import { signIn, signOut } from './api';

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
