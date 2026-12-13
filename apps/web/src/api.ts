export type UserRole = 'ADMIN' | 'HOD' | 'TEACHER';

export type AuthUser = {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  collegeId: string;
  teacherId: string | null;
  branchIds: string[];
};

export type AuthSession = {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
};

type ApiErrorBody = { error?: { message?: string; code?: string } };

const API_BASE = '/api/v1';

async function readError(response: Response): Promise<Error> {
  let message = `Request failed (${response.status}).`;
  try {
    const body = await response.json() as ApiErrorBody;
    if (body.error?.message) message = body.error.message;
  } catch {
    // Keep the status-based message when the response is not JSON.
  }
  return new Error(message);
}

export async function signIn(email: string, password: string): Promise<AuthSession> {
  const response = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw await readError(response);
  return await response.json() as AuthSession;
}

export async function signOut(refreshToken: string): Promise<void> {
  const response = await fetch(`${API_BASE}/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!response.ok && response.status !== 401) throw await readError(response);
}
