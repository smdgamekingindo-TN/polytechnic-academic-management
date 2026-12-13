import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

const ISSUER = 'pams-api';
const AUDIENCE = 'pams-clients';
const ACCESS_TOKEN_TTL = '15m';

function accessTokenKey(): Uint8Array {
  const secret = process.env.AUTH_ACCESS_TOKEN_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('AUTH_ACCESS_TOKEN_SECRET must contain at least 32 characters.');
  }
  return new TextEncoder().encode(secret);
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export async function signAccessToken(user: {
  id: string;
  role: 'ADMIN' | 'HOD' | 'TEACHER';
  collegeId: string;
}): Promise<string> {
  return new SignJWT({ role: user.role, collegeId: user.collegeId })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(user.id)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_TTL)
    .sign(accessTokenKey());
}

export async function verifyAccessToken(token: string): Promise<{ userId: string } | null> {
  try {
    const { payload } = await jwtVerify(token, accessTokenKey(), {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ['HS256'],
    });
    if (typeof payload.sub !== 'string') return null;
    return { userId: payload.sub };
  } catch {
    return null;
  }
}
