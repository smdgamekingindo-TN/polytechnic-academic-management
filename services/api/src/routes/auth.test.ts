import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { signAccessToken } from '../auth/tokens.js';

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  provisionUser: vi.fn(),
  listUsers: vi.fn(),
  updateUser: vi.fn(),
  refreshSession: vi.fn(),
  revokeSession: vi.fn(),
  getAuthenticatedUser: vi.fn(),
}));

vi.mock('../auth/service.js', () => mocks);

describe('authentication routes', () => {
  const app = createApp(async () => undefined);

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.AUTH_ACCESS_TOKEN_SECRET = 'test-secret-that-is-at-least-thirty-two-characters';
  });

  it('returns a generic authentication failure for invalid credentials', async () => {
    mocks.login.mockResolvedValue(null);
    const response = await request(app).post('/api/v1/auth/login').send({
      email: 'user@example.com',
      password: 'wrong-password',
    });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects malformed login input before calling the service', async () => {
    const response = await request(app).post('/api/v1/auth/login').send({
      email: 'not-an-email',
      password: '',
    });
    expect(response.status).toBe(400);
    expect(mocks.login).not.toHaveBeenCalled();
  });

  it('requires authentication for the current-user endpoint', async () => {
    const response = await request(app).get('/api/v1/auth/me');
    expect(response.status).toBe(401);
  });

  it('returns the current active account from a valid access token', async () => {
    const user = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'admin@example.com',
      fullName: 'PAMS Admin',
      role: 'ADMIN' as const,
      collegeId: '22222222-2222-4222-8222-222222222222',
      teacherId: null,
      branchIds: [],
    };
    mocks.getAuthenticatedUser.mockResolvedValue(user);
    const token = await signAccessToken({ id: user.id, role: user.role, collegeId: user.collegeId });
    const response = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
    expect(response.body.user).toEqual(user);
  });

  it('does not allow a teacher token to provision accounts', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    const collegeId = '22222222-2222-4222-8222-222222222222';
    mocks.getAuthenticatedUser.mockResolvedValue({
      id: userId, email: 'teacher@example.com', fullName: 'Teacher', role: 'TEACHER',
      collegeId, teacherId: '33333333-3333-4333-8333-333333333333', branchIds: [],
    });
    const token = await signAccessToken({ id: userId, role: 'TEACHER', collegeId });
    const response = await request(app).post('/api/v1/auth/users')
      .set('Authorization', `Bearer ${token}`)
      .send({ email: 'new@example.com', fullName: 'New User', password: 'a-very-secure-password', role: 'HOD', branchIds: [] });
    expect(response.status).toBe(403);
    expect(mocks.provisionUser).not.toHaveBeenCalled();
  });

  it('rotates a refresh token and returns scoped user metadata', async () => {
    const refreshed = {
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'admin@example.com',
        fullName: 'PAMS Admin',
        role: 'ADMIN' as const,
        collegeId: '22222222-2222-4222-8222-222222222222',
        teacherId: null,
        branchIds: ['branch-1'],
      },
      accessToken: 'new-access-token',
      refreshToken: 'r'.repeat(48),
      refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z',
    };
    mocks.refreshSession.mockResolvedValue(refreshed);
    const response = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: 'o'.repeat(48) });
    expect(response.status).toBe(200);
    expect(response.body).toEqual(refreshed);
  });

  it('returns 401 when refresh token is invalid or revoked', async () => {
    mocks.refreshSession.mockResolvedValue(null);
    const response = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: 'o'.repeat(48) });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_REFRESH_TOKEN');
  });

  it('lists and updates users for Admin only', async () => {
    const adminToken = await signAccessToken({
      id: '11111111-1111-4111-8111-111111111111',
      role: 'ADMIN',
      collegeId: '22222222-2222-4222-8222-222222222222',
    });
    mocks.getAuthenticatedUser.mockResolvedValue({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'admin@example.com',
      fullName: 'PAMS Admin',
      role: 'ADMIN',
      collegeId: '22222222-2222-4222-8222-222222222222',
      teacherId: null,
      branchIds: [],
    });
    mocks.listUsers.mockResolvedValue([{ id: 'u1', email: 't@example.com', role: 'TEACHER', isActive: true }]);
    const listRes = await request(app).get('/api/v1/auth/users').set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.users).toHaveLength(1);

    mocks.updateUser.mockResolvedValue({ id: 'u1', email: 't@example.com', role: 'TEACHER', isActive: false });
    const patchRes = await request(app)
      .patch('/api/v1/auth/users/u1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.user.isActive).toBe(false);
  });
});
