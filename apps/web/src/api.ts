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


export type Branch = { id: string; name: string; code: string };
export type Section = { id: string; branchId: string; semesterId: string; yearOfStudy: number; name: string };
export type TimetableSummary = {
  id: string; sectionId: string; version: number; status: 'DRAFT' | 'GENERATED' | 'PUBLISHED' | 'ARCHIVED';
  name: string | null; generatedAt: string | null; publishedAt: string | null; _count: { entries: number };
};
export type PeriodSlot = {
  id: string; sequence: number; label: string; startsAtMinute: number; endsAtMinute: number; type: 'PERIOD' | 'BREAK';
};
export type TimetableEntry = {
  id: string; dayOfWeek: number; sessionType: 'THEORY' | 'PRACTICAL';
  periodSlot: PeriodSlot;
  room: { id: string; code: string; name: string; type: 'CLASSROOM' | 'LABORATORY' };
  teachingAssignment: {
    id: string;
    teacher: { id: string; fullName: string };
    subject: { id: string; code: string; name: string; type: string };
  };
};
export type TimetableDetail = TimetableSummary & {
  section: {
    id: string; name: string; yearOfStudy: number;
    branch: { id: string; name: string; code: string };
    semester: { id: string; number: number; name: string | null; academicYear: { id: string; name: string } };
  };
  entries: TimetableEntry[];
  weeklySchedule: { workingDays: number[]; periodSlots: PeriodSlot[] };
};

async function authenticatedRequest<T>(path: string, accessToken: string): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw await readError(response);
  return await response.json() as T;
}

export async function listBranches(accessToken: string): Promise<Branch[]> {
  const result = await authenticatedRequest<{ branches: Branch[] }>('/branches', accessToken);
  return result.branches;
}

export async function listSections(accessToken: string, branchId: string): Promise<Section[]> {
  const result = await authenticatedRequest<{ sections: Section[] }>(`/branches/${branchId}/sections`, accessToken);
  return result.sections;
}

export async function listTimetables(accessToken: string, sectionId: string): Promise<TimetableSummary[]> {
  const result = await authenticatedRequest<{ timetables: TimetableSummary[] }>(`/sections/${sectionId}/timetables`, accessToken);
  return result.timetables;
}

export async function getTimetable(accessToken: string, timetableId: string): Promise<TimetableDetail> {
  const result = await authenticatedRequest<{ timetable: TimetableDetail }>(`/timetables/${timetableId}`, accessToken);
  return result.timetable;
}
