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

export async function refreshSession(refreshToken: string): Promise<AuthSession> {
  const response = await fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!response.ok) throw await readError(response);
  return await response.json() as AuthSession;
}

type AuthSessionHandler = {
  getSession: () => AuthSession | null;
  onSessionRefreshed: (next: AuthSession) => void;
  onSessionExpired: () => void;
};

let authSessionHandler: AuthSessionHandler | null = null;
let inFlightRefresh: Promise<AuthSession> | null = null;

export function configureAuthSessionHandler(handler: AuthSessionHandler | null): void {
  authSessionHandler = handler;
}

async function refreshWithSingleFlight(refreshToken: string): Promise<AuthSession> {
  if (!inFlightRefresh) {
    inFlightRefresh = refreshSession(refreshToken).finally(() => {
      inFlightRefresh = null;
    });
  }
  return inFlightRefresh;
}

async function fetchWithAuth(path: string, accessToken: string, init: RequestInit = {}): Promise<Response> {
  const makeHeaders = (token: string): Record<string, string> => ({
    ...(init.headers as Record<string, string> | undefined),
    Authorization: `Bearer ${token}`,
  });

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: makeHeaders(accessToken),
  });

  if (response.status !== 401 || !authSessionHandler) {
    return response;
  }

  const current = authSessionHandler.getSession();
  if (!current?.refreshToken) {
    return response;
  }

  try {
    const next = await refreshWithSingleFlight(current.refreshToken);
    authSessionHandler.onSessionRefreshed(next);
    return await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: makeHeaders(next.accessToken),
    });
  } catch (error) {
    authSessionHandler.onSessionExpired();
    throw error;
  }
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
  const response = await fetchWithAuth(path, accessToken);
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


export type TeachingAssignment = {
  id: string; teacherId: string; subjectId: string; sectionId: string;
  teacher: { id: string; fullName: string };
  subject: { id: string; code: string; name: string; type: string };
  section: { id: string; name: string; yearOfStudy: number; branch: { id: string; code: string; name: string }; semester: { id: string; number: number; name: string | null } };
};
export type AttendanceStudent = { id: string; pin: string; fullName: string };
export type AttendanceRecord = {
  id: string; studentId: string; status: 'PRESENT' | 'ABSENT';
  student: AttendanceStudent;
  corrections: Array<{ id: string; previousStatus: 'PRESENT' | 'ABSENT'; newStatus: 'PRESENT' | 'ABSENT'; reason: string; createdAt: string; actor: { id: string; fullName: string } }>;
};
export type AttendanceSession = {
  id: string; attendanceDate: string; createdAt: string;
  teachingAssignment: TeachingAssignment;
  records?: AttendanceRecord[];
  _count?: { records: number };
};
export async function listTeachingAssignments(accessToken: string, sectionId?: string): Promise<TeachingAssignment[]> {
  const query = sectionId ? `?sectionId=${encodeURIComponent(sectionId)}` : '';
  const result = await authenticatedRequest<{ assignments: TeachingAssignment[] }>(`/teaching-assignments${query}`, accessToken);
  return result.assignments;
}
export async function listSectionStudents(accessToken: string, sectionId: string): Promise<AttendanceStudent[]> {
  const result = await authenticatedRequest<{ students: Array<AttendanceStudent & { enrollments: Array<{ sectionId: string }> }> }>(`/students?sectionId=${encodeURIComponent(sectionId)}`, accessToken);
  return result.students.filter(student => student.enrollments.some(enrollment => enrollment.sectionId === sectionId)).map(({ id, pin, fullName }) => ({ id, pin, fullName }));
}
export async function listAttendanceSessions(accessToken: string, sectionId: string): Promise<AttendanceSession[]> {
  const result = await authenticatedRequest<{ sessions: AttendanceSession[] }>(`/attendance-sessions?sectionId=${encodeURIComponent(sectionId)}`, accessToken);
  return result.sessions;
}
export async function getAttendanceSession(accessToken: string, sessionId: string): Promise<AttendanceSession> {
  const result = await authenticatedRequest<{ session: AttendanceSession }>(`/attendance-sessions/${sessionId}`, accessToken);
  return result.session;
}
export async function createAttendanceSession(accessToken: string, payload: { teachingAssignmentId: string; attendanceDate: string; records: Array<{ studentId: string; status: 'PRESENT' | 'ABSENT' }> }): Promise<{ sessionId: string }> {
  const response = await fetchWithAuth('/attendance-sessions', accessToken, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  if (!response.ok) throw await readError(response);
  return await response.json() as { sessionId: string };
}
export async function correctAttendanceRecord(accessToken: string, recordId: string, status: 'PRESENT' | 'ABSENT', reason: string): Promise<void> {
  const response = await fetchWithAuth(`/attendance-records/${recordId}`, accessToken, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, reason }),
  });
  if (!response.ok) throw await readError(response);
}



async function postJson<T>(path: string, accessToken: string, body?: unknown): Promise<T> {
  const response = await fetchWithAuth(path, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await readError(response);
  return await response.json() as T;
}

export async function createTimetableDraft(accessToken: string, sectionId: string, name?: string): Promise<TimetableSummary> {
  const result = await postJson<{ timetable: TimetableSummary }>(`/sections/${sectionId}/timetables`, accessToken, name ? { name } : {});
  return result.timetable;
}

export async function generateTimetable(accessToken: string, timetableId: string): Promise<{ entryCount: number; searchNodes: number }> {
  return postJson<{ entryCount: number; searchNodes: number }>(`/timetables/${timetableId}/generate`, accessToken);
}

export async function transitionTimetable(
  accessToken: string,
  timetableId: string,
  action: 'GENERATE' | 'PUBLISH' | 'ARCHIVE',
): Promise<TimetableSummary> {
  const result = await postJson<{ timetable: TimetableSummary }>(`/timetables/${timetableId}/transitions`, accessToken, { action });
  return result.timetable;
}

export type AcademicYear = { id: string; name: string; startsOn: string; endsOn: string };
export type Teacher = { id: string; teacherCode: string; fullName: string };
export type Subject = { id: string; branchId: string; code: string; name: string; type: 'THEORY' | 'PRACTICAL' };
export type Room = { id: string; branchId: string | null; code: string; name: string; type: 'CLASSROOM' | 'LABORATORY'; capacity: number };

export async function createBranch(accessToken: string, payload: { name: string; code: string }): Promise<Branch> {
  const result = await postJson<{ branch: Branch }>('/branches', accessToken, payload);
  return result.branch;
}
export async function listAcademicYears(accessToken: string): Promise<AcademicYear[]> {
  const result = await authenticatedRequest<{ academicYears: AcademicYear[] }>('/academic-years', accessToken);
  return result.academicYears;
}
export type Semester = { id: string; academicYearId: string; number: number; name: string | null; startsOn: string | null; endsOn: string | null };
export async function listSemesters(accessToken: string, academicYearId: string): Promise<Semester[]> {
  const result = await authenticatedRequest<{ semesters: Semester[] }>(`/academic-years/${encodeURIComponent(academicYearId)}/semesters`, accessToken);
  return result.semesters;
}
export async function createSemester(accessToken: string, academicYearId: string, payload: {
  number: number; name?: string; startsOn?: string; endsOn?: string;
}): Promise<Semester> {
  const result = await postJson<{ semester: Semester }>(`/academic-years/${encodeURIComponent(academicYearId)}/semesters`, accessToken, payload);
  return result.semester;
}
export async function createSection(accessToken: string, branchId: string, payload: {
  semesterId: string; yearOfStudy: number; name: string;
}): Promise<Section> {
  const result = await postJson<{ section: Section }>(`/branches/${encodeURIComponent(branchId)}/sections`, accessToken, payload);
  return result.section;
}
export async function createTeachingAssignment(accessToken: string, payload: {
  teacherId: string; subjectId: string; sectionId: string;
}): Promise<TeachingAssignment> {
  const result = await postJson<{ assignment: TeachingAssignment }>('/teaching-assignments', accessToken, payload);
  return result.assignment;
}

export async function createAcademicYear(accessToken: string, payload: { name: string; startsOn: string; endsOn: string }): Promise<AcademicYear> {
  const result = await postJson<{ academicYear: AcademicYear }>('/academic-years', accessToken, payload);
  return result.academicYear;
}
export async function listTeachers(accessToken: string): Promise<Teacher[]> {
  const result = await authenticatedRequest<{ teachers: Teacher[] }>('/teachers', accessToken);
  return result.teachers;
}
export async function createTeacher(accessToken: string, payload: { teacherCode: string; fullName: string }): Promise<Teacher> {
  const result = await postJson<{ teacher: Teacher }>('/teachers', accessToken, payload);
  return result.teacher;
}
export async function listSubjects(accessToken: string): Promise<Subject[]> {
  const result = await authenticatedRequest<{ subjects: Subject[] }>('/subjects', accessToken);
  return result.subjects;
}
export async function createSubject(accessToken: string, payload: { branchId: string; code: string; name: string; type: 'THEORY' | 'PRACTICAL' }): Promise<Subject> {
  const result = await postJson<{ subject: Subject }>('/subjects', accessToken, payload);
  return result.subject;
}
export async function listRooms(accessToken: string): Promise<Room[]> {
  const result = await authenticatedRequest<{ rooms: Room[] }>('/rooms', accessToken);
  return result.rooms;
}
export async function createRoom(accessToken: string, payload: { code: string; name: string; type: 'CLASSROOM' | 'LABORATORY'; capacity: number; branchId?: string }): Promise<Room> {
  const result = await postJson<{ room: Room }>('/rooms', accessToken, payload);
  return result.room;
}


export type AttendanceReportStudent = {
  studentId: string;
  pin: string;
  fullName: string;
  conductedSessions: number;
  presentSessions: number;
  absentSessions: number;
  attendancePercentage: number;
  isShortage: boolean;
};

export type AttendanceSummaryReport = {
  section: {
    id: string;
    name: string;
    yearOfStudy: number;
    branch: { id: string; code: string; name: string };
  };
  threshold: number;
  totalSessions: number;
  totalStudents: number;
  shortageCount: number;
  students: AttendanceReportStudent[];
};

export async function getAttendanceSummaryReport(
  accessToken: string,
  sectionId: string,
  threshold: number,
): Promise<AttendanceSummaryReport> {
  const result = await authenticatedRequest<{ report: AttendanceSummaryReport }>(
    `/reports/attendance-summary?sectionId=${encodeURIComponent(sectionId)}&threshold=${encodeURIComponent(String(threshold))}`,
    accessToken,
  );
  return result.report;
}


export type ImportRowResult = { row: number; status: 'imported' | 'rejected'; message: string };
export type BulkImportResult = { imported: number; rejected: number; results: ImportRowResult[] };
export async function importStudents(accessToken: string, payload: {
  academicYearId: string; sectionId: string; students: Array<{ pin: string; fullName: string }>;
}): Promise<BulkImportResult> {
  return postJson<BulkImportResult>('/imports/students', accessToken, payload);
}
export async function importTeachers(accessToken: string, payload: {
  teachers: Array<{ teacherCode: string; fullName: string }>;
}): Promise<BulkImportResult> {
  return postJson<BulkImportResult>('/imports/teachers', accessToken, payload);
}


export type MarkCorrection = { id: string; previousMarks: string | number; newMarks: string | number; reason: string; createdAt: string; actor: { id: string; fullName: string } };
export type MarkEntry = { id: string; studentId: string; marks: string | number; updatedAt: string; student: AttendanceStudent; corrections: MarkCorrection[] };
export type Assessment = {
  id: string; title: string; category: string; maxMarks: string | number; assessmentDate: string | null;
  status: 'DRAFT' | 'FINALIZED'; finalizedAt: string | null; createdAt: string;
  teachingAssignment: TeachingAssignment; entries: MarkEntry[];
};
export async function listAssessments(accessToken: string, teachingAssignmentId: string): Promise<Assessment[]> {
  const result = await authenticatedRequest<{ assessments: Assessment[] }>(`/teaching-assignments/${encodeURIComponent(teachingAssignmentId)}/assessments`, accessToken);
  return result.assessments;
}
export async function getAssessment(accessToken: string, assessmentId: string): Promise<Assessment> {
  const result = await authenticatedRequest<{ assessment: Assessment }>(`/assessments/${encodeURIComponent(assessmentId)}`, accessToken);
  return result.assessment;
}
export async function createAssessment(accessToken: string, teachingAssignmentId: string, payload: { title: string; category: string; maxMarks: number; assessmentDate?: string }): Promise<Assessment> {
  const result = await postJson<{ assessment: Assessment }>(`/teaching-assignments/${encodeURIComponent(teachingAssignmentId)}/assessments`, accessToken, payload);
  return result.assessment;
}
export async function saveAssessmentMarks(accessToken: string, assessmentId: string, entries: Array<{ studentId: string; marks: number; reason?: string }>): Promise<void> {
  const response = await fetchWithAuth(`/assessments/${encodeURIComponent(assessmentId)}/marks`, accessToken, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ entries }),
  });
  if (!response.ok) throw await readError(response);
}
export async function finalizeAssessment(accessToken: string, assessmentId: string): Promise<void> {
  await postJson<{ assessment: { id: string; status: 'FINALIZED' } }>(`/assessments/${encodeURIComponent(assessmentId)}/finalize`, accessToken);
}


export type AiConfiguration = {
  provider: 'GEMINI';
  configured: boolean;
  enabled: boolean;
  model: string;
  updatedAt: string | null;
};
export async function getAiConfiguration(accessToken: string): Promise<AiConfiguration> {
  const result = await authenticatedRequest<{ configuration: AiConfiguration }>('/admin/ai-configuration', accessToken);
  return result.configuration;
}
export async function saveAiConfiguration(accessToken: string, payload: { apiKey?: string; model: string; enabled: boolean }): Promise<AiConfiguration> {
  const response = await fetchWithAuth('/admin/ai-configuration', accessToken, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  if (!response.ok) throw await readError(response);
  return (await response.json() as { configuration: AiConfiguration }).configuration;
}
export async function testAiConfiguration(accessToken: string): Promise<{ connected: true; provider: 'GEMINI'; model: string }> {
  const response = await fetchWithAuth('/admin/ai-configuration/test', accessToken, { method: 'POST' });
  if (!response.ok) throw await readError(response);
  return await response.json() as { connected: true; provider: 'GEMINI'; model: string };
}
export async function deleteAiConfiguration(accessToken: string): Promise<void> {
  const response = await fetchWithAuth('/admin/ai-configuration', accessToken, { method: 'DELETE' });
  if (!response.ok) throw await readError(response);
}
