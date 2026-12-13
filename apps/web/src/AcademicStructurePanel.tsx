import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  createSection,
  createSemester,
  createTeachingAssignment,
  listAcademicYears,
  listSections,
  listSemesters,
  listTeachingAssignments,
  listSubjects,
  listTeachers,
  type AcademicYear,
  type AuthSession,
  type Branch,
  type Section,
  type Semester,
  type Subject,
  type Teacher,
  type TeachingAssignment,
} from './api';

type Props = { session: AuthSession; branches: Branch[] };

export function AcademicStructurePanel({ session, branches }: Props): React.JSX.Element {
  const isAdmin = session.user.role === 'ADMIN';
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [assignments, setAssignments] = useState<TeachingAssignment[]>([]);
  const [yearId, setYearId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [semesterId, setSemesterId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [semesterNumber, setSemesterNumber] = useState(1);
  const [semesterName, setSemesterName] = useState('');
  const [semesterStart, setSemesterStart] = useState('');
  const [semesterEnd, setSemesterEnd] = useState('');
  const [sectionYear, setSectionYear] = useState(1);
  const [sectionName, setSectionName] = useState('A');
  const [teacherId, setTeacherId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const branchSections = useMemo(() => sections.filter(item => item.branchId === branchId), [sections, branchId]);
  const branchSubjects = useMemo(() => subjects.filter(item => item.branchId === branchId), [subjects, branchId]);

  async function loadStructure() {
    setLoading(true);
    setError('');
    try {
      const [nextYears, nextTeachers, nextSubjects, sectionGroups, nextAssignments] = await Promise.all([
        listAcademicYears(session.accessToken),
        listTeachers(session.accessToken),
        listSubjects(session.accessToken),
        Promise.all(branches.map(branch => listSections(session.accessToken, branch.id))),
        listTeachingAssignments(session.accessToken, ''),
      ]);
      const nextSections = sectionGroups.flat();
      const semesterGroups = await Promise.all(nextYears.map(year => listSemesters(session.accessToken, year.id)));
      setYears(nextYears);
      setTeachers(nextTeachers);
      setSubjects(nextSubjects);
      setSections(nextSections);
      setSemesters(semesterGroups.flat());
      setAssignments(nextAssignments);
      setYearId(current => current || nextYears[0]?.id || '');
      setBranchId(current => current || branches[0]?.id || '');
      setTeacherId(current => current || nextTeachers[0]?.id || '');
      setSubjectId(current => current || nextSubjects[0]?.id || '');
      setSectionId(current => current || nextSections[0]?.id || '');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load academic structure.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadStructure(); }, [session.accessToken, branches.map(item => item.id).join('|')]);

  useEffect(() => {
    if (!semesters.some(item => item.id === semesterId)) setSemesterId(semesters[0]?.id ?? '');
  }, [semesters, semesterId]);

  useEffect(() => {
    if (!branchSections.some(item => item.id === sectionId)) setSectionId(branchSections[0]?.id ?? '');
  }, [branchSections, sectionId]);

  useEffect(() => {
    if (!branchSubjects.some(item => item.id === subjectId)) setSubjectId(branchSubjects[0]?.id ?? '');
  }, [branchSubjects, subjectId]);

  async function submit(action: () => Promise<void>, message: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try { await action(); setNotice(message); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save changes.'); }
    finally { setBusy(false); }
  }

  async function addSemester(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submit(async () => {
      const created = await createSemester(session.accessToken, yearId, {
        number: semesterNumber,
        ...(semesterName.trim() ? { name: semesterName.trim() } : {}),
        ...(semesterStart ? { startsOn: semesterStart } : {}),
        ...(semesterEnd ? { endsOn: semesterEnd } : {}),
      });
      setSemesters(current => [...current, created].sort((a, b) => a.number - b.number));
      setSemesterId(created.id);
      setSemesterName('');
      setSemesterStart('');
      setSemesterEnd('');
    }, 'Semester created.');
  }

  async function addSection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submit(async () => {
      const created = await createSection(session.accessToken, branchId, {
        semesterId, yearOfStudy: sectionYear, name: sectionName.trim(),
      });
      setSections(current => [...current, created]);
      setSectionId(created.id);
    }, 'Section created.');
  }

  async function addAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submit(async () => {
      const created = await createTeachingAssignment(session.accessToken, { teacherId, subjectId, sectionId });
      setAssignments(current => [...current, created]);
    }, 'Teacher assigned to section and subject.');
  }

  const visibleAssignments = assignments.filter(item => item.section.branch.id === branchId);

  return (
    <section className="attendance-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">COLLEGE INFORMATION</p>
          <h1>Academic structure</h1>
          <p className="intro">Configure semesters, class sections, and teacher–subject assignments.</p>
        </div>
        <button type="button" className="secondary-button" onClick={() => void loadStructure()} disabled={loading || busy}>Refresh</button>
      </div>

      {error && <p className="form-error attendance-message" role="alert">{error}</p>}
      {notice && <p className="attendance-notice" role="status">{notice}</p>}
      {loading ? <div className="empty-state">Loading academic structure…</div> : (
        <div className="setup-grid">
          <div className="attendance-card">
            <h2>Semesters</h2>
            {isAdmin && (
              <form className="setup-form" onSubmit={addSemester}>
                <label>Academic year
                  <select value={yearId} onChange={event => setYearId(event.target.value)} required>
                    {years.map(year => <option key={year.id} value={year.id}>{year.name}</option>)}
                  </select>
                </label>
                <label>Semester number<input type="number" min={1} max={12} value={semesterNumber} onChange={event => setSemesterNumber(Number(event.target.value))} required /></label>
                <label>Semester name (optional)<input value={semesterName} onChange={event => setSemesterName(event.target.value)} placeholder="e.g. First semester" /></label>
                <label>Starts on (optional)<input type="date" value={semesterStart} onChange={event => setSemesterStart(event.target.value)} /></label>
                <label>Ends on (optional)<input type="date" value={semesterEnd} onChange={event => setSemesterEnd(event.target.value)} /></label>
                <button className="primary-button" type="submit" disabled={busy || !yearId}>Create semester</button>
              </form>
            )}
            {!semesters.length ? <div className="empty-state">No semesters configured.</div> : (
              <ul className="setup-list">{semesters.map(item => (
                <li key={item.id}><strong>Semester {item.number}</strong><span>{years.find(year => year.id === item.academicYearId)?.name ?? 'Academic year'}{item.name ? ` · ${item.name}` : ''}</span></li>
              ))}</ul>
            )}
          </div>

          <div className="attendance-card">
            <h2>Sections</h2>
            {isAdmin && (
              <form className="setup-form" onSubmit={addSection}>
                <label>Branch
                  <select value={branchId} onChange={event => setBranchId(event.target.value)} required>
                    {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}
                  </select>
                </label>
                <label>Semester
                  <select value={semesterId} onChange={event => setSemesterId(event.target.value)} required>
                    {semesters.map(item => <option key={item.id} value={item.id}>{years.find(year => year.id === item.academicYearId)?.name} · Sem {item.number}</option>)}
                  </select>
                </label>
                <label>Year of study<input type="number" min={1} max={6} value={sectionYear} onChange={event => setSectionYear(Number(event.target.value))} required /></label>
                <label>Section name<input value={sectionName} onChange={event => setSectionName(event.target.value)} maxLength={40} required /></label>
                <button className="primary-button" type="submit" disabled={busy || !branchId || !semesterId}>Create section</button>
              </form>
            )}
            {!branchSections.length ? <div className="empty-state">No sections configured for this branch.</div> : (
              <ul className="setup-list">{branchSections.map(item => (
                <li key={item.id}><strong>Year {item.yearOfStudy} · {item.name}</strong><span>{semesters.find(semester => semester.id === item.semesterId)?.name ?? `Semester ${semesters.find(semester => semester.id === item.semesterId)?.number ?? ''}`}</span></li>
              ))}</ul>
            )}
          </div>

          <div className="attendance-card">
            <h2>Teacher assignments</h2>
            {isAdmin && (
              <form className="setup-form" onSubmit={addAssignment}>
                <label>Branch
                  <select value={branchId} onChange={event => setBranchId(event.target.value)} required>
                    {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}
                  </select>
                </label>
                <label>Section
                  <select value={sectionId} onChange={event => setSectionId(event.target.value)} required>
                    {branchSections.map(item => <option key={item.id} value={item.id}>Year {item.yearOfStudy} · {item.name}</option>)}
                  </select>
                </label>
                <label>Subject
                  <select value={subjectId} onChange={event => setSubjectId(event.target.value)} required>
                    {branchSubjects.map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
                  </select>
                </label>
                <label>Teacher
                  <select value={teacherId} onChange={event => setTeacherId(event.target.value)} required>
                    {teachers.map(item => <option key={item.id} value={item.id}>{item.teacherCode} · {item.fullName}</option>)}
                  </select>
                </label>
                <button className="primary-button" type="submit" disabled={busy || !sectionId || !subjectId || !teacherId}>Assign teacher</button>
              </form>
            )}
            {!visibleAssignments.length ? <div className="empty-state">No teacher assignments for this branch.</div> : (
              <ul className="setup-list">{visibleAssignments.map(item => (
                <li key={item.id}><strong>{item.subject.code} · {item.subject.name}</strong><span>{item.section.name} · {item.teacher.fullName}</span></li>
              ))}</ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
