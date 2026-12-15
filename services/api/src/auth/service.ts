import argon2 from 'argon2';
import { prisma } from '../db/prisma.js';
import { createRefreshToken, hashRefreshToken, signAccessToken } from './tokens.js';

const REFRESH_TOKEN_DAYS = 30;

type PublicUser = {
  id: string;
  email: string;
  fullName: string;
  role: 'ADMIN' | 'HOD' | 'TEACHER';
  collegeId: string;
  teacherId: string | null;
  branchIds: string[];
};

function publicUser(user: {
  id: string;
  email: string;
  fullName: string;
  role: 'ADMIN' | 'HOD' | 'TEACHER';
  collegeId: string;
  teacherId: string | null;
  branchAccess: { branchId: string }[];
}): PublicUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    collegeId: user.collegeId,
    teacherId: user.teacherId,
    branchIds: user.branchAccess.map((item) => item.branchId),
  };
}


async function resolveEffectiveBranchScope(user: {
  id: string;
  email: string;
  fullName: string;
  role: 'ADMIN' | 'HOD' | 'TEACHER';
  collegeId: string;
  teacherId: string | null;
  branchAccess: { branchId: string }[];
}) {
  if (user.role === 'ADMIN') {
    const branches = await prisma.branch.findMany({
      where: { collegeId: user.collegeId },
      select: { id: true },
    });
    return { ...user, branchAccess: branches.map((branch) => ({ branchId: branch.id })) };
  }
  if (user.role === 'TEACHER' && user.teacherId) {
    const assignments = await prisma.teachingAssignment.findMany({
      where: { teacherId: user.teacherId },
      select: { section: { select: { branchId: true } } },
    });
    const branchIds = [...new Set(assignments.map((item) => item.section.branchId))];
    return { ...user, branchAccess: branchIds.map((branchId) => ({ branchId })) };
  }
  return user;
}

async function issueSession(user: Parameters<typeof publicUser>[0]) {
  const refreshToken = createRefreshToken();
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000);
  await prisma.refreshSession.create({
    data: { userId: user.id, tokenHash: hashRefreshToken(refreshToken), expiresAt },
  });
  return {
    user: publicUser(user),
    accessToken: await signAccessToken(user),
    refreshToken,
    refreshTokenExpiresAt: expiresAt.toISOString(),
  };
}

export async function login(email: string, password: string) {
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    include: { branchAccess: { select: { branchId: true } } },
  });

  // Use the same public failure for unknown, disabled and incorrect-password accounts.
  if (!user || !user.isActive || !(await argon2.verify(user.passwordHash, password))) {
    return null;
  }

  return issueSession(await resolveEffectiveBranchScope(user));
}

export async function refreshSession(token: string) {
  const tokenHash = hashRefreshToken(token);
  const now = new Date();

  const rotated = await prisma.$transaction(async (tx) => {
    const existing = await tx.refreshSession.findUnique({
      where: { tokenHash },
      include: { user: { include: { branchAccess: { select: { branchId: true } } } } },
    });

    if (!existing || existing.revokedAt || existing.expiresAt <= now || !existing.user.isActive) {
      return null;
    }

    const nextToken = createRefreshToken();
    const nextHash = hashRefreshToken(nextToken);
    const nextExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000);

    const claimed = await tx.refreshSession.updateMany({
      where: { id: existing.id, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now, replacedByTokenHash: nextHash },
    });
    if (claimed.count !== 1) return null;

    await tx.refreshSession.create({
      data: { userId: existing.userId, tokenHash: nextHash, expiresAt: nextExpiresAt },
    });

    return {
      user: existing.user,
      refreshToken: nextToken,
      refreshTokenExpiresAt: nextExpiresAt.toISOString(),
    };
  });

  if (!rotated) return null;

  const scopedUser = await resolveEffectiveBranchScope(rotated.user);
  return {
    user: publicUser(scopedUser),
    accessToken: await signAccessToken(scopedUser),
    refreshToken: rotated.refreshToken,
    refreshTokenExpiresAt: rotated.refreshTokenExpiresAt,
  };
}

export async function revokeSession(token: string): Promise<void> {
  await prisma.refreshSession.updateMany({
    where: { tokenHash: hashRefreshToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

type AuthUserPayload = ReturnType<typeof publicUser>;
const authUserCache = new Map<string, { value: AuthUserPayload; expiresAtMs: number }>();
const AUTH_USER_CACHE_TTL_MS = 10_000;

export function clearAuthUserCache(userId?: string): void {
  if (userId) {
    authUserCache.delete(userId);
  } else {
    authUserCache.clear();
  }
}

export async function getAuthenticatedUser(userId: string) {
  const now = Date.now();
  if (!process.env.VITEST) {
    const cached = authUserCache.get(userId);
    if (cached && cached.expiresAtMs > now) {
      return cached.value;
    }
  }
  const user = await prisma.user.findFirst({
    where: { id: userId, isActive: true },
    include: { branchAccess: { select: { branchId: true } } },
  });
  if (!user) {
    authUserCache.delete(userId);
    return null;
  }
  const resolved = publicUser(await resolveEffectiveBranchScope(user));
  if (!process.env.VITEST) {
    authUserCache.set(userId, { value: resolved, expiresAtMs: now + AUTH_USER_CACHE_TTL_MS });
  }
  return resolved;
}

export async function provisionUser(input: {
  email: string;
  fullName: string;
  password: string;
  role: 'HOD' | 'TEACHER';
  collegeId: string;
  teacherId?: string;
  branchIds?: string[];
}) {
  const branchIds = [...new Set(input.branchIds ?? [])];
  if (input.role === 'HOD' && branchIds.length === 0) {
    throw new Error('HOD_BRANCH_SCOPE_REQUIRED');
  }
  if (input.role === 'TEACHER' && !input.teacherId) {
    throw new Error('TEACHER_PROFILE_REQUIRED');
  }

  return prisma.$transaction(async (tx) => {
    if (branchIds.length > 0) {
      const matchingBranches = await tx.branch.count({
        where: { id: { in: branchIds }, collegeId: input.collegeId },
      });
      if (matchingBranches !== branchIds.length) throw new Error('INVALID_BRANCH_SCOPE');
    }
    if (input.teacherId) {
      const teacher = await tx.teacher.findFirst({
        where: { id: input.teacherId, collegeId: input.collegeId },
        select: { id: true },
      });
      if (!teacher) throw new Error('INVALID_TEACHER_PROFILE');
    }

    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const user = await tx.user.create({
      data: {
        collegeId: input.collegeId,
        email: input.email.toLowerCase(),
        fullName: input.fullName,
        passwordHash,
        role: input.role,
        ...(input.teacherId ? { teacherId: input.teacherId } : {}),
        branchAccess: { create: branchIds.map((branchId) => ({ branchId })) },
      },
      include: { branchAccess: { select: { branchId: true } } },
    });
    return publicUser(user);
  });
}

export async function listUsers(collegeId: string) {
  const users = await prisma.user.findMany({
    where: { collegeId },
    orderBy: [{ role: 'asc' }, { fullName: 'asc' }],
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      collegeId: true,
      teacherId: true,
      isActive: true,
      createdAt: true,
      branchAccess: { select: { branchId: true } },
    },
  });
  return users.map((user) => ({
    ...publicUser(user),
    isActive: user.isActive,
    createdAt: user.createdAt,
  }));
}

export async function updateUser(input: {
  collegeId: string;
  userId: string;
  actorId: string;
  fullName?: string;
  isActive?: boolean;
  branchIds?: string[];
}) {
  if (input.userId === input.actorId && input.isActive === false) {
    throw new Error('CANNOT_DEACTIVATE_SELF');
  }
  clearAuthUserCache(input.userId);
  const existing = await prisma.user.findFirst({
    where: { id: input.userId, collegeId: input.collegeId },
    include: { branchAccess: { select: { branchId: true } } },
  });
  if (!existing) return null;

  const branchIds = input.branchIds ? [...new Set(input.branchIds)] : undefined;
  if (existing.role === 'HOD' && branchIds !== undefined && branchIds.length === 0) {
    throw new Error('HOD_BRANCH_SCOPE_REQUIRED');
  }

  return prisma.$transaction(async (tx) => {
    if (branchIds && branchIds.length > 0) {
      const count = await tx.branch.count({
        where: { id: { in: branchIds }, collegeId: input.collegeId },
      });
      if (count !== branchIds.length) throw new Error('INVALID_BRANCH_SCOPE');
    }
    if (branchIds !== undefined) {
      await tx.userBranchAccess.deleteMany({ where: { userId: existing.id } });
      if (branchIds.length > 0) {
        await tx.userBranchAccess.createMany({
          data: branchIds.map((branchId) => ({ userId: existing.id, branchId })),
        });
      }
    }
    const updated = await tx.user.update({
      where: { id: existing.id },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: { branchAccess: { select: { branchId: true } } },
    });
    if (input.isActive === false) {
      await tx.refreshSession.updateMany({
        where: { userId: existing.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { ...publicUser(updated), isActive: updated.isActive, createdAt: updated.createdAt };
  });
}
