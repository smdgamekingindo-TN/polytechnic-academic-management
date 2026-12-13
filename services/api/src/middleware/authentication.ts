import type { RequestHandler } from 'express';
import { getAuthenticatedUser } from '../auth/service.js';
import { verifyAccessToken } from '../auth/tokens.js';

declare global {
  namespace Express {
    interface Request {
      auth?: {
        id: string;
        email: string;
        fullName: string;
        role: 'ADMIN' | 'HOD' | 'TEACHER';
        collegeId: string;
        teacherId: string | null;
        branchIds: string[];
      };
    }
  }
}

export const authenticate: RequestHandler = async (request, response, next) => {
  const authorization = request.header('authorization');
  const match = authorization?.match(/^Bearer ([^\s]+)$/i);
  if (!match) {
    response.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication is required.' } });
    return;
  }

  const verified = await verifyAccessToken(match[1]);
  if (!verified) {
    response.status(401).json({ error: { code: 'INVALID_ACCESS_TOKEN', message: 'The access token is invalid or expired.' } });
    return;
  }

  const user = await getAuthenticatedUser(verified.userId);
  if (!user) {
    response.status(401).json({ error: { code: 'ACCOUNT_UNAVAILABLE', message: 'The account is unavailable.' } });
    return;
  }

  request.auth = { ...user };
  next();
};

export function requireRoles(...roles: Array<'ADMIN' | 'HOD' | 'TEACHER'>): RequestHandler {
  return (request, response, next) => {
    if (!request.auth) {
      response.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication is required.' } });
      return;
    }
    if (!roles.includes(request.auth.role)) {
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'You do not have permission to perform this action.' } });
      return;
    }
    next();
  };
}

export function requireBranchAccess(branchIdFromRequest: (request: Express.Request) => string | undefined): RequestHandler {
  return (request, response, next) => {
    const auth = request.auth;
    const branchId = branchIdFromRequest(request);
    if (!auth) {
      response.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication is required.' } });
      return;
    }
    if (auth.role === 'ADMIN' || (branchId && auth.role === 'HOD' && auth.branchIds.includes(branchId))) {
      next();
      return;
    }
    response.status(403).json({ error: { code: 'FORBIDDEN', message: 'You do not have access to this branch.' } });
  };
}
