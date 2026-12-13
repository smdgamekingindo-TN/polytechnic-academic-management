import { useEffect, useMemo, useState } from 'react';
import {
  listSections, listTeachingAssignments, listSectionStudents, listAttendanceSessions,
  getAttendanceSession, createAttendanceSession, correctAttendanceRecord,
  type AuthSession, type Branch, type Section, type TeachingAssignment,
  type AttendanceStudent, type AttendanceSession,
} from './api';
import { ConfirmDialog } from './components/ConfirmDialog';

type Props = { session: AuthSession; branches: Branch[] };
type Mark = 'PRESENT' | 'ABSENT';
export const localTodayDate = (now = new Date()): string => {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export function AttendancePanel({ session, branches }: Props): React.JSX.Element {
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');
  const [sections, setSections] = useState<Section[]>([]);
  const [sectionId, setSectionId] = useState('');
  const [assignments, setAssignments] = useState<TeachingAssignment[]>([]);
  const [assignmentId, setAssignmentId] = useState('');
  const [students, setStudents] = useState<AttendanceStudent[]>([]);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [date, setDate] = useState(() => localTodayDate());
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [selected, setSelected] = useState<AttendanceSession | null>(null);
  const [reasonByRecord, setReasonByRecord] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [loadingSection, setLoadingSection] = useState(false);
  const [loadingRegister, setLoadingRegister] = useState(false);
  const [studentQuery, setStudentQuery] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!branchId && branches.length > 0) {
      setBranchId(branches[0].id);
    }
  }, [branches, branchId]);

  useEffect(() => {
    if (!session || !branchId) { setSections([]); setSectionId(''); return; }
    let active = true;
    listSections(session.accessToken, branchId).then(items => {
      if (!active) return;
      setSections(items); setSectionId(items[0]?.id ?? '');
    }).catch(e => active && setError(e instanceof Error ? e.message : 'Unable to load sections.'));
    return () => { active = false; };
  }, [session, branchId]);

  useEffect(() => {
    if (!sectionId) { setAssignments([]); setStudents([]); setSessions([]); setSelected(null); return; }
    let active = true; setLoadingSection(true); setError('');
    Promise.all([
      listTeachingAssignments(session.accessToken, sectionId),
      listSectionStudents(session.accessToken, sectionId),
      listAttendanceSessions(session.accessToken, sectionId),
    ]).then(([nextAssignments, nextStudents, nextSessions]) => {
      if (!active) return;
      setAssignments(nextAssignments); setAssignmentId(nextAssignments[0]?.id ?? '');
      setStudents(nextStudents); setMarks(Object.fromEntries(nextStudents.map(student => [student.id, 'PRESENT'])));
      setSessions(nextSessions); setSelected(null);
    }).catch(e => active && setError(e instanceof Error ? e.message : 'Unable to load attendance data.'))
      .finally(() => { if (active) setLoadingSection(false); });
    return () => { active = false; };
  }, [session, sectionId]);

  const counts = useMemo(() => {
    const present = Object.values(marks).filter(value => value === 'PRESENT').length;
    return { present, absent: students.length - present };
  }, [marks, students.length]);

  const filteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      student => student.fullName.toLowerCase().includes(q) || student.pin.toLowerCase().includes(q),
    );
  }, [students, studentQuery]);

  const existingSessionForDate = useMemo(() => {
    if (!assignmentId || !date) return null;
    return sessions.find(
      item =>
        item.teachingAssignment.id === assignmentId &&
        item.attendanceDate.slice(0, 10) === date,
    ) ?? null;
  }, [sessions, assignmentId, date]);

  const selectedAssignment = useMemo(
    () => assignments.find(item => item.id === assignmentId) ?? null,
    [assignments, assignmentId],
  );

  function markAll(status: Mark) {
    setMarks(Object.fromEntries(students.map(student => [student.id, status])));
  }

  async function refreshSessions() {
    const next = await listAttendanceSessions(session.accessToken, sectionId);
    setSessions(next);
  }

  async function submitAttendance() {
    if (!assignmentId || !students.length) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await createAttendanceSession(session.accessToken, {
        teachingAssignmentId: assignmentId, attendanceDate: date,
        records: students.map(student => ({ studentId: student.id, status: marks[student.id] ?? 'PRESENT' })),
      });
      await refreshSessions();
      setConfirmOpen(false);
      setNotice(`Attendance saved. Session ${result.sessionId.slice(0, 8)}.`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save attendance.'); }
    finally { setBusy(false); }
  }

  async function openSession(item: AttendanceSession) {
    setLoadingRegister(true); setError(''); setNotice('');
    try { setSelected(await getAttendanceSession(session.accessToken, item.id)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to open attendance register.'); }
    finally { setLoadingRegister(false); }
  }

  async function saveCorrection(recordId: string, status: Mark) {
    const reason = (reasonByRecord[recordId] ?? '').trim();
    if (reason.length < 3) { setError('Enter a correction reason (at least 3 characters).'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      await correctAttendanceRecord(session.accessToken, recordId, status, reason);
      if (selected) setSelected(await getAttendanceSession(session.accessToken, selected.id));
      await refreshSessions();
      setReasonByRecord(current => ({ ...current, [recordId]: '' }));
      setNotice('Attendance correction recorded in the audit history.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to correct attendance.'); }
    finally { setBusy(false); }
  }

  return <section className="attendance-page">
    <div className="page-heading"><div><p className="eyebrow">CLASSROOM OPERATIONS</p><h1>Attendance</h1><p className="intro">Record present/absent status and review saved class registers. Changes are recorded with an audit reason.</p></div></div>
    <div className="attendance-filters">
      <label>Branch<select value={branchId} onChange={e => setBranchId(e.target.value)}><option value="">Select branch</option>{branches.map(b => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}</select></label>
      <label>Section<select value={sectionId} onChange={e => setSectionId(e.target.value)}><option value="">Select section</option>{sections.map(s => <option key={s.id} value={s.id}>Year {s.yearOfStudy} · {s.name}</option>)}</select></label>
    </div>
    {error && <p className="form-error attendance-message" role="alert">{error}</p>}
    {notice && <p className="attendance-notice" role="status">{notice}</p>}
    {!sectionId ? <div className="empty-state">Select a branch and section to continue.</div> : <>
      <div className="attendance-layout">
        <section className="attendance-card">
          <div className="attendance-card-heading"><div><p className="eyebrow">NEW REGISTER</p><h2>Mark attendance</h2></div><span className="attendance-count">{students.length} students</span></div>
          <div className="attendance-form-grid">
            <label>Subject / faculty<select value={assignmentId} onChange={e => setAssignmentId(e.target.value)}><option value="">Select teaching assignment</option>{assignments.map(a => <option key={a.id} value={a.id}>{a.subject.code} · {a.subject.name} — {a.teacher.fullName}</option>)}</select></label>
            <label>Attendance date<input type="date" value={date} max={localTodayDate()} onChange={e => setDate(e.target.value)} /></label>
          </div>
          <div className="attendance-summary"><span><strong>{counts.present}</strong> Present</span><span><strong>{counts.absent}</strong> Absent</span></div>
          {existingSessionForDate && (
            <p className="attendance-warning" role="status">
              A register for this subject on {date} is already saved. Review it under Saved registers before creating another session.
            </p>
          )}
          {students.length > 0 && (
            <div className="roster-toolbar">
              <input
                type="search"
                aria-label="Search students by name or PIN"
                placeholder="Search by name or PIN…"
                value={studentQuery}
                onChange={e => setStudentQuery(e.target.value)}
              />
              <div className="roster-bulk-actions">
                <button type="button" className="secondary-button" onClick={() => markAll('PRESENT')} disabled={busy}>All present</button>
                <button type="button" className="secondary-button" onClick={() => markAll('ABSENT')} disabled={busy}>All absent</button>
              </div>
            </div>
          )}
          {loadingSection ? <div className="empty-state">Loading class roster…</div> : !students.length ? <div className="empty-state">No enrolled students were found for this section.</div> : !filteredStudents.length ? <div className="empty-state">No students match “{studentQuery}”.</div> : <div className="roster-list">
            {filteredStudents.map(student => <div className="roster-row" key={student.id}><div><strong>{student.fullName}</strong><small>{student.pin}</small></div><div className="mark-toggle"><button type="button" className={marks[student.id] === 'PRESENT' ? 'mark-button present selected' : 'mark-button present'} onClick={() => setMarks(current => ({ ...current, [student.id]: 'PRESENT' }))}>Present</button><button type="button" className={marks[student.id] === 'ABSENT' ? 'mark-button absent selected' : 'mark-button absent'} onClick={() => setMarks(current => ({ ...current, [student.id]: 'ABSENT' }))}>Absent</button></div></div>)}
          </div>}
          <button className="primary-button attendance-submit" type="button" disabled={busy || loadingSection || !assignmentId || !students.length} onClick={() => setConfirmOpen(true)}>{busy ? 'Saving…' : 'Save attendance register'}</button>
        </section>
        <section className="attendance-card">
          <div className="attendance-card-heading"><div><p className="eyebrow">HISTORY & REVIEW</p><h2>Saved registers</h2></div><span className="attendance-count">{sessions.length} sessions</span></div>
          {loadingSection ? <div className="empty-state">Loading saved registers…</div> : !sessions.length ? <div className="empty-state">No attendance sessions recorded for this section.</div> : <div className="session-list">{sessions.map(item => <button type="button" className={selected?.id === item.id ? 'session-item active' : 'session-item'} key={item.id} onClick={() => openSession(item)}><span><strong>{new Date(item.attendanceDate).toLocaleDateString()}</strong><small>{item.teachingAssignment.subject.code} · {item.teachingAssignment.subject.name}</small><small>{item.teachingAssignment.teacher.fullName}</small></span><span className="session-total">{item._count?.records ?? '—'} records</span></button>)}</div>}
          {loadingRegister && <div className="empty-state">Loading register details…</div>}
          {!loadingRegister && selected?.records && <div className="register-detail"><h3>Register details</h3><p className="muted">{selected.teachingAssignment.subject.name} · {selected.teachingAssignment.section.name} · {new Date(selected.attendanceDate).toLocaleDateString()}</p>
            {selected.records.map(record => <div className="review-record" key={record.id}><div className="review-record-top"><span><strong>{record.student.fullName}</strong><small>{record.student.pin}</small></span><span className={record.status === 'PRESENT' ? 'record-status present-text' : 'record-status absent-text'}>{record.status}</span></div>
              <div className="correction-controls"><input aria-label={`Correction reason for ${record.student.fullName}`} placeholder="Reason for correction" value={reasonByRecord[record.id] ?? ''} onChange={e => setReasonByRecord(current => ({ ...current, [record.id]: e.target.value }))} /><button type="button" disabled={busy || record.status === 'PRESENT'} onClick={() => saveCorrection(record.id, 'PRESENT')}>Set present</button><button type="button" disabled={busy || record.status === 'ABSENT'} onClick={() => saveCorrection(record.id, 'ABSENT')}>Set absent</button></div>
              {record.corrections.length > 0 && <details className="correction-history"><summary>{record.corrections.length} correction(s)</summary>{record.corrections.map(change => <p key={change.id}>{change.previousStatus} → {change.newStatus} · {change.reason} · {change.actor.fullName} · {new Date(change.createdAt).toLocaleString()}</p>)}</details>}
            </div>)}
          </div>}
        </section>
      </div>
    </>}
    <ConfirmDialog
      open={confirmOpen}
      title="Save attendance register"
      description={`${selectedAssignment ? `${selectedAssignment.subject.code} · ${selectedAssignment.subject.name}` : 'Selected class'} on ${date}: ${counts.present} present, ${counts.absent} absent.`}
      confirmLabel="Save register"
      busy={busy}
      onConfirm={submitAttendance}
      onCancel={() => setConfirmOpen(false)}
    />
  </section>;
}
