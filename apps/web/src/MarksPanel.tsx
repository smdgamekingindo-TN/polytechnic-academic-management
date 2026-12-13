import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  createAssessment, finalizeAssessment, getAssessment, listAssessments, listSectionStudents,
  listTeachingAssignments, saveAssessmentMarks,
  type Assessment, type AttendanceStudent, type AuthSession, type TeachingAssignment,
} from './api';

type Props = { session: AuthSession };

export function MarksPanel({ session }: Props): React.JSX.Element {
  const isManager = session.user.role === 'ADMIN' || session.user.role === 'HOD';
  const [assignments, setAssignments] = useState<TeachingAssignment[]>([]);
  const [assignmentId, setAssignmentId] = useState('');
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [assessmentId, setAssessmentId] = useState('');
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [students, setStudents] = useState<AttendanceStudent[]>([]);
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('INTERNAL');
  const [maxMarks, setMaxMarks] = useState('20');
  const [assessmentDate, setAssessmentDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedAssignment = useMemo(
    () => assignments.find(item => item.id === assignmentId) ?? null,
    [assignments, assignmentId],
  );
  const existingMarks = useMemo(() => new Map(
    (assessment?.entries ?? []).map(entry => [entry.studentId, Number(entry.marks)]),
  ), [assessment]);

  async function refreshAssessments(targetId?: string) {
    if (!assignmentId) { setAssessments([]); setAssessmentId(''); return; }
    const items = await listAssessments(session.accessToken, assignmentId);
    setAssessments(items);
    const nextId = targetId ?? assessmentId;
    setAssessmentId(nextId && items.some(item => item.id === nextId) ? nextId : items[0]?.id ?? '');
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    listTeachingAssignments(session.accessToken)
      .then(items => {
        if (!active) return;
        setAssignments(items);
        setAssignmentId(current => current && items.some(item => item.id === current) ? current : items[0]?.id ?? '');
      })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load teaching assignments.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [session.accessToken]);

  useEffect(() => {
    let active = true;
    setAssessment(null); setStudents([]); setMarks({}); setReasons({});
    if (!assignmentId) { setAssessments([]); setAssessmentId(''); return; }
    setLoading(true); setError('');
    listAssessments(session.accessToken, assignmentId)
      .then(items => {
        if (!active) return;
        setAssessments(items);
        setAssessmentId(items[0]?.id ?? '');
      })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load assessments.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [session.accessToken, assignmentId]);

  useEffect(() => {
    let active = true;
    setAssessment(null); setStudents([]); setMarks({}); setReasons({});
    if (!assessmentId || !selectedAssignment) return;
    setLoading(true); setError('');
    Promise.all([
      getAssessment(session.accessToken, assessmentId),
      listSectionStudents(session.accessToken, selectedAssignment.sectionId),
    ])
      .then(([detail, roster]) => {
        if (!active) return;
        setAssessment(detail);
        setStudents(roster);
        const saved = new Map(detail.entries.map(entry => [entry.studentId, String(entry.marks)]));
        setMarks(Object.fromEntries(roster.map(student => [student.id, saved.get(student.id) ?? ''])));
      })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load the assessment roster.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [session.accessToken, assessmentId, selectedAssignment]);

  async function createNewAssessment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!assignmentId) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const created = await createAssessment(session.accessToken, assignmentId, {
        title: title.trim(), category: category.trim(), maxMarks: Number(maxMarks),
        ...(assessmentDate ? { assessmentDate } : {}),
      });
      setTitle(''); setAssessmentDate('');
      await refreshAssessments(created.id);
      setNotice('Assessment created. Enter marks for the section roster.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to create assessment.');
    } finally { setBusy(false); }
  }

  async function handleSaveMarks() {
    if (!assessment || assessment.status !== 'DRAFT') return;
    setBusy(true); setError(''); setNotice('');
    try {
      const entries = students.map(student => {
        const raw = marks[student.id] ?? '';
        if (raw.trim() === '') throw new Error(`Enter marks for ${student.fullName} before saving.`);
        const value = Number(raw);
        if (!Number.isFinite(value) || value < 0 || value > Number(assessment.maxMarks)) {
          throw new Error(`Marks for ${student.fullName} must be between 0 and ${assessment.maxMarks}.`);
        }
        const previous = existingMarks.get(student.id);
        const reason = reasons[student.id]?.trim();
        if (previous !== undefined && previous !== value && (!reason || reason.length < 3)) {
          throw new Error(`Provide a correction reason (at least 3 characters) for ${student.fullName}.`);
        }
        return { studentId: student.id, marks: value, ...(previous !== undefined && previous !== value ? { reason } : {}) };
      });
      await saveAssessmentMarks(session.accessToken, assessment.id, entries);
      const refreshed = await getAssessment(session.accessToken, assessment.id);
      setAssessment(refreshed);
      setReasons({});
      setNotice(`Saved marks for ${entries.length} students.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save marks.');
    } finally { setBusy(false); }
  }

  async function handleFinalize() {
    if (!assessment || !isManager) return;
    if (!window.confirm('Finalize this assessment? Marks will become read-only.')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await finalizeAssessment(session.accessToken, assessment.id);
      const refreshed = await getAssessment(session.accessToken, assessment.id);
      setAssessment(refreshed);
      setNotice('Assessment finalized. Marks are now locked.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to finalize assessment.');
    } finally { setBusy(false); }
  }

  return (
    <section className="attendance-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">ASSESSMENT MANAGEMENT</p>
          <h1>Marks</h1>
          <p className="intro">Create assessments, enter marks for enrolled students, and review recorded corrections.</p>
        </div>
      </div>

      {error && <p className="form-error attendance-message" role="alert">{error}</p>}
      {notice && <p className="attendance-notice" role="status">{notice}</p>}

      <section className="filters" aria-label="Marks filters">
        <label>Teaching assignment
          <select value={assignmentId} onChange={event => setAssignmentId(event.target.value)}>
            <option value="">Select teaching assignment</option>
            {assignments.map(item => <option key={item.id} value={item.id}>{item.section.branch.code} · {item.section.name} · {item.subject.code} · {item.teacher.fullName}</option>)}
          </select>
        </label>
        <label>Assessment
          <select value={assessmentId} onChange={event => setAssessmentId(event.target.value)} disabled={!assessments.length}>
            <option value="">Select assessment</option>
            {assessments.map(item => <option key={item.id} value={item.id}>{item.title} · {item.category} · {item.status}</option>)}
          </select>
        </label>
        <div className="filter-summary">
          <span>{selectedAssignment ? `${selectedAssignment.subject.code} · ${selectedAssignment.subject.name}` : 'No assignment selected'}</span>
          <small>{selectedAssignment ? `${selectedAssignment.section.branch.name} · ${selectedAssignment.section.name}` : 'Choose an assignment to continue'}</small>
        </div>
      </section>

      {loading && <div className="empty-state">Loading marks workspace…</div>}
      {!loading && !assignments.length && <div className="empty-state">No teaching assignments are available in your account scope.</div>}
      {!loading && selectedAssignment && (
        <div className="setup-grid marks-layout">
          <section className="attendance-card">
            <h2>Create assessment</h2>
            <form className="setup-form" onSubmit={createNewAssessment}>
              <label>Assessment title<input value={title} onChange={event => setTitle(event.target.value)} maxLength={120} placeholder="e.g. Mid-term examination 1" required /></label>
              <label>Category<input value={category} onChange={event => setCategory(event.target.value)} maxLength={80} placeholder="e.g. INTERNAL" required /></label>
              <label>Maximum marks<input type="number" min="0.01" max="999999.99" step="0.01" value={maxMarks} onChange={event => setMaxMarks(event.target.value)} required /></label>
              <label>Assessment date (optional)<input type="date" value={assessmentDate} onChange={event => setAssessmentDate(event.target.value)} /></label>
              <button className="primary-button" type="submit" disabled={busy || !assignmentId}>Create assessment</button>
            </form>
            <p className="muted">Pass marks, grade boundaries, and internal/external formulas are not assumed here.</p>
          </section>

          <section className="attendance-card marks-roster-card">
            <div className="section-card-heading">
              <div><h2>{assessment?.title ?? 'Student marks'}</h2><p className="muted">{assessment ? `${assessment.category} · Maximum ${assessment.maxMarks} marks` : 'Select an assessment or create one.'}</p></div>
              {assessment && <span className={assessment.status === 'FINALIZED' ? 'status-pill status-published' : 'status-pill'}>{assessment.status}</span>}
            </div>
            {assessment && (
              <>
                <div className="marks-table-wrap">
                  <table className="marks-table">
                    <thead><tr><th>PIN</th><th>Student</th><th>Marks / {assessment.maxMarks}</th><th>Correction reason</th></tr></thead>
                    <tbody>
                      {students.map(student => {
                        const previous = existingMarks.get(student.id);
                        const changed = previous !== undefined && marks[student.id] !== '' && Number(marks[student.id]) !== previous;
                        return <tr key={student.id}>
                          <td>{student.pin}</td><td>{student.fullName}</td>
                          <td><input aria-label={`Marks for ${student.fullName}`} type="number" min="0" max={Number(assessment.maxMarks)} step="0.01" value={marks[student.id] ?? ''} disabled={assessment.status !== 'DRAFT' || busy} onChange={event => setMarks(current => ({ ...current, [student.id]: event.target.value }))} /></td>
                          <td>{changed && assessment.status === 'DRAFT' ? <input aria-label={`Correction reason for ${student.fullName}`} value={reasons[student.id] ?? ''} disabled={busy} onChange={event => setReasons(current => ({ ...current, [student.id]: event.target.value }))} placeholder="Required for changes" /> : previous !== undefined ? <span className="muted">—</span> : <span className="muted">New entry</span>}</td>
                        </tr>;
                      })}
                      {!students.length && <tr><td colSpan={4}>No students are enrolled in this section.</td></tr>}
                    </tbody>
                  </table>
                </div>
                {assessment.status === 'DRAFT' && (
                  <div className="timetable-actions">
                    <button type="button" className="primary-button" onClick={handleSaveMarks} disabled={busy || !students.length}>{busy ? 'Saving…' : 'Save marks'}</button>
                    {isManager && <button type="button" className="secondary-button" onClick={handleFinalize} disabled={busy || !students.length || assessment.entries.length !== students.length}>Finalize assessment</button>}
                  </div>
                )}
                {assessment.status === 'FINALIZED' && <p className="attendance-notice">This assessment is finalized and read-only.</p>}
                {assessment.entries.some(entry => entry.corrections.length > 0) && (
                  <div className="correction-history">
                    <h3>Correction history</h3>
                    {assessment.entries.flatMap(entry => entry.corrections.map(correction => (
                      <p key={correction.id}><strong>{entry.student.fullName}</strong>: {correction.previousMarks} → {correction.newMarks} · {correction.reason} <span className="muted">by {correction.actor.fullName} · {new Date(correction.createdAt).toLocaleString()}</span></p>
                    )))}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
