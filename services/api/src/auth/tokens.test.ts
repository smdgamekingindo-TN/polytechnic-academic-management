import { beforeEach, describe, expect, it } from 'vitest';
import { createRefreshToken, hashRefreshToken, signAccessToken, verifyAccessToken } from './tokens.js';

describe('authentication token helpers', () => {
  beforeEach(() => {
    process.env.AUTH_ACCESS_TOKEN_SECRET = 'test-secret-that-is-at-least-thirty-two-characters';
  });

  it('signs and verifies a short-lived access token', async () => {
    const token = await signAccessToken({ id: 'user-1', role: 'ADMIN', collegeId: 'college-1' });
    await expect(verifyAccessToken(token)).resolves.toEqual({ userId: 'user-1' });
  });

  it('rejects malformed and tampered access tokens', async () => {
    await expect(verifyAccessToken('not-a-jwt')).resolves.toBeNull();
    const token = await signAccessToken({ id: 'user-1', role: 'ADMIN', collegeId: 'college-1' });
    await expect(verifyAccessToken(token + 'tampered')).resolves.toBeNull();
  });

  it('creates opaque refresh tokens and stores only deterministic hashes', () => {
    const first = createRefreshToken();
    const second = createRefreshToken();
    expect(first).not.toBe(second);
    expect(first.length).toBeGreaterThanOrEqual(40);
    expect(hashRefreshToken(first)).toHaveLength(64);
    expect(hashRefreshToken(first)).toBe(hashRefreshToken(first));
    expect(hashRefreshToken(first)).not.toBe(first);
  });
});
