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

  return issueSession(user);
}

export async function refreshSession(token: string) {
  const tokenHash = hashRefreshToken(token);
  const now = new Date();

  return prisma.$transaction(async (tx) => {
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
      user: publicUser(existing.user),
      accessToken: await signAccessToken(existing.user),
      refreshToken: nextToken,
      refreshTokenExpiresAt: nextExpiresAt.toISOString(),
    };
  });
}

export async function revokeSession(token: string): Promise<void> {
  await prisma.refreshSession.updateMany({
    where: { tokenHash: hashRefreshToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function getAuthenticatedUser(userId: string) {
  const user = await prisma.user.findFirst({
    where: { id: userId, isActive: true },
    include: { branchAccess: { select: { branchId: true } } },
  });
  return user ? publicUser(user) : null;
}
