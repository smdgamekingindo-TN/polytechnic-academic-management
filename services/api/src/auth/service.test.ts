import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    $transaction: vi.fn(),
    branch: { findMany: vi.fn() },
    teachingAssignment: { findMany: vi.fn() },
  },
}));

vi.mock('../db/prisma.js', () => ({ prisma: prismaMock }));

import { refreshSession } from './service.js';

describe('auth service refreshSession', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.AUTH_ACCESS_TOKEN_SECRET = 'test-secret-that-is-at-least-thirty-two-characters';
  });

  it('resolves all college branchIds for ADMIN on refresh', async () => {
    const tx = {
      refreshSession: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'session-1',
          userId: 'admin-1',
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          user: {
            id: 'admin-1',
            email: 'admin@college.test',
            fullName: 'College Admin',
            role: 'ADMIN' as const,
            collegeId: 'college-1',
            teacherId: null,
            isActive: true,
            branchAccess: [],
          },
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn().mockResolvedValue({}),
      },
    };
    prismaMock.$transaction.mockImplementation(async (callback: (client: typeof tx) => unknown) => callback(tx));
    prismaMock.branch.findMany.mockResolvedValue([{ id: 'branch-1' }, { id: 'branch-2' }]);

    const result = await refreshSession('a'.repeat(48));

    expect(result).not.toBeNull();
    expect(result?.user.branchIds).toEqual(['branch-1', 'branch-2']);
    expect(prismaMock.branch.findMany).toHaveBeenCalledWith({
      where: { collegeId: 'college-1' },
      select: { id: true },
    });
  });

  it('resolves assigned branchIds for TEACHER on refresh', async () => {
    const tx = {
      refreshSession: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'session-2',
          userId: 'teacher-user-1',
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          user: {
            id: 'teacher-user-1',
            email: 'teacher@college.test',
            fullName: 'Teacher One',
            role: 'TEACHER' as const,
            collegeId: 'college-1',
            teacherId: 'teacher-1',
            isActive: true,
            branchAccess: [],
          },
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn().mockResolvedValue({}),
      },
    };
    prismaMock.$transaction.mockImplementation(async (callback: (client: typeof tx) => unknown) => callback(tx));
    prismaMock.teachingAssignment.findMany.mockResolvedValue([
      { section: { branchId: 'branch-1' } },
      { section: { branchId: 'branch-1' } },
      { section: { branchId: 'branch-3' } },
    ]);

    const result = await refreshSession('b'.repeat(48));

    expect(result).not.toBeNull();
    expect(result?.user.branchIds).toEqual(['branch-1', 'branch-3']);
    expect(prismaMock.teachingAssignment.findMany).toHaveBeenCalledWith({
      where: { teacherId: 'teacher-1' },
      select: { section: { select: { branchId: true } } },
    });
  });

  it('returns null when the refresh session is missing or revoked', async () => {
    const tx = {
      refreshSession: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    };
    prismaMock.$transaction.mockImplementation(async (callback: (client: typeof tx) => unknown) => callback(tx));

    const result = await refreshSession('c'.repeat(48));
    expect(result).toBeNull();
  });
});
