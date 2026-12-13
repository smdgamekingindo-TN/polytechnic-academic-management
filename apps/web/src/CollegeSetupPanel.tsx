import { useEffect, useState, type FormEvent } from 'react';
import { CollegeImportPanel } from './CollegeImportPanel';
import { AcademicStructurePanel } from './AcademicStructurePanel';
import {
  createBranch,
  listAcademicYears,
  createAcademicYear,
  listTeachers,
  createTeacher,
  listSubjects,
  createSubject,
  listRooms,
  createRoom,
  type AuthSession,
  type Branch,
  type AcademicYear,
  type Teacher,
  type Subject,
  type Room,
} from './api';

type Props = {
  session: AuthSession;
  branches: Branch[];
  onBranchesChanged: () => void;
};

type SetupTab = 'branches' | 'years' | 'teachers' | 'subjects' | 'rooms' | 'structure' | 'imports';

export function CollegeSetupPanel({ session, branches, onBranchesChanged }: Props): React.JSX.Element {
  const isAdmin = session.user.role === 'ADMIN';
  const [tab, setTab] = useState<SetupTab>('branches');
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Form states
  const [branchCode, setBranchCode] = useState('');
  const [branchName, setBranchName] = useState('');
  const [yearName, setYearName] = useState('');
  const [yearStart, setYearStart] = useState('');
  const [yearEnd, setYearEnd] = useState('');
  const [teacherCode, setTeacherCode] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [subjectBranchId, setSubjectBranchId] = useState(branches[0]?.id ?? '');
  const [subjectCode, setSubjectCode] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [subjectType, setSubjectType] = useState<'THEORY' | 'PRACTICAL'>('THEORY');
  const [roomCode, setRoomCode] = useState('');
  const [roomName, setRoomName] = useState('');
  const [roomType, setRoomType] = useState<'CLASSROOM' | 'LABORATORY'>('CLASSROOM');
  const [roomCapacity, setRoomCapacity] = useState(60);

  useEffect(() => {
    if (!subjectBranchId && branches.length > 0) setSubjectBranchId(branches[0].id);
  }, [branches, subjectBranchId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([
      listAcademicYears(session.accessToken),
      listTeachers(session.accessToken),
      listSubjects(session.accessToken),
      listRooms(session.accessToken),
    ])
      .then(([nextYears, nextTeachers, nextSubjects, nextRooms]) => {
        if (!active) return;
        setYears(nextYears);
        setTeachers(nextTeachers);
        setSubjects(nextSubjects);
        setRooms(nextRooms);
      })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load setup data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session]);

  async function runCreate(action: () => Promise<void>, successMessage: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(successMessage);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Operation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddBranch(e: FormEvent) {
    e.preventDefault();
    await runCreate(async () => {
      await createBranch(session.accessToken, { code: branchCode.trim(), name: branchName.trim() });
      setBranchCode('');
      setBranchName('');
      onBranchesChanged();
    }, 'Branch created.');
  }

  async function handleAddYear(e: FormEvent) {
    e.preventDefault();
    await runCreate(async () => {
      const created = await createAcademicYear(session.accessToken, {
        name: yearName.trim(),
        startsOn: yearStart,
        endsOn: yearEnd,
      });
      setYears(current => [created, ...current]);
      setYearName('');
    }, 'Academic year created.');
  }

  async function handleAddTeacher(e: FormEvent) {
    e.preventDefault();
    await runCreate(async () => {
      const created = await createTeacher(session.accessToken, {
        teacherCode: teacherCode.trim(),
        fullName: teacherName.trim(),
      });
      setTeachers(current => [...current, created]);
      setTeacherCode('');
      setTeacherName('');
    }, 'Teacher created.');
  }

  async function handleAddSubject(e: FormEvent) {
    e.preventDefault();
    await runCreate(async () => {
      const created = await createSubject(session.accessToken, {
        branchId: subjectBranchId,
        code: subjectCode.trim(),
        name: subjectName.trim(),
        type: subjectType,
      });
      setSubjects(current => [...current, created]);
      setSubjectCode('');
      setSubjectName('');
    }, 'Subject created.');
  }

  async function handleAddRoom(e: FormEvent) {
    e.preventDefault();
    await runCreate(async () => {
      const created = await createRoom(session.accessToken, {
        code: roomCode.trim(),
        name: roomName.trim(),
        type: roomType,
        capacity: roomCapacity,
      });
      setRooms(current => [...current, created]);
      setRoomCode('');
      setRoomName('');
    }, 'Room created.');
  }

  return (
    <section className="attendance-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">COLLEGE INFORMATION</p>
          <h1>College setup</h1>
          <p className="intro">Manage branches, academic years, teachers, subjects, and rooms/laboratories.</p>
        </div>
      </div>

      <div className="setup-tabs" role="tablist" aria-label="College setup categories">
        <button type="button" role="tab" aria-selected={tab === 'branches'} className={tab === 'branches' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('branches')}>Branches ({branches.length})</button>
        <button type="button" role="tab" aria-selected={tab === 'years'} className={tab === 'years' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('years')}>Academic years ({years.length})</button>
        <button type="button" role="tab" aria-selected={tab === 'teachers'} className={tab === 'teachers' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('teachers')}>Teachers ({teachers.length})</button>
        <button type="button" role="tab" aria-selected={tab === 'subjects'} className={tab === 'subjects' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('subjects')}>Subjects ({subjects.length})</button>
        <button type="button" role="tab" aria-selected={tab === 'rooms'} className={tab === 'rooms' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('rooms')}>Rooms & Labs ({rooms.length})</button>
        <button type="button" role="tab" aria-selected={tab === 'structure'} className={tab === 'structure' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('structure')}>Academic structure</button>
        <button type="button" role="tab" aria-selected={tab === 'imports'} className={tab === 'imports' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('imports')}>Bulk import</button>
      </div>

      {error && <p className="form-error attendance-message" role="alert">{error}</p>}
      {notice && <p className="attendance-notice" role="status">{notice}</p>}
      {loading && <div className="empty-state">Loading college setup records…</div>}

      {!loading && tab === 'structure' && <AcademicStructurePanel session={session} branches={branches} />}
      {!loading && tab === 'imports' && <CollegeImportPanel session={session} branches={branches} />}

      {!loading && tab === 'branches' && (
        <div className="setup-grid">
          {isAdmin && (
            <form className="attendance-card setup-form" onSubmit={handleAddBranch}>
              <h2>Add branch</h2>
              <label>Branch code<input value={branchCode} onChange={e => setBranchCode(e.target.value)} placeholder="e.g. CM" required /></label>
              <label>Branch name<input value={branchName} onChange={e => setBranchName(e.target.value)} placeholder="e.g. Computer Engineering" required /></label>
              <button type="submit" className="primary-button" disabled={busy}>Create branch</button>
            </form>
          )}
          <div className="attendance-card">
            <h2>Configured branches</h2>
            {!branches.length ? <div className="empty-state">No branches configured.</div> : (
              <ul className="setup-list">{branches.map(b => <li key={b.id}><strong>{b.code}</strong><span>{b.name}</span></li>)}</ul>
            )}
          </div>
        </div>
      )}

      {!loading && tab === 'years' && (
        <div className="setup-grid">
          {isAdmin && (
            <form className="attendance-card setup-form" onSubmit={handleAddYear}>
              <h2>Add academic year</h2>
              <label>Name<input value={yearName} onChange={e => setYearName(e.target.value)} placeholder="e.g. 2026-2027" required /></label>
              <label>Starts on<input type="date" value={yearStart} onChange={e => setYearStart(e.target.value)} required /></label>
              <label>Ends on<input type="date" value={yearEnd} onChange={e => setYearEnd(e.target.value)} required /></label>
              <button type="submit" className="primary-button" disabled={busy}>Create academic year</button>
            </form>
          )}
          <div className="attendance-card">
            <h2>Academic years</h2>
            {!years.length ? <div className="empty-state">No academic years configured.</div> : (
              <ul className="setup-list">{years.map(y => <li key={y.id}><strong>{y.name}</strong><span>{y.startsOn.slice(0, 10)} → {y.endsOn.slice(0, 10)}</span></li>)}</ul>
            )}
          </div>
        </div>
      )}

      {!loading && tab === 'teachers' && (
        <div className="setup-grid">
          {isAdmin && (
            <form className="attendance-card setup-form" onSubmit={handleAddTeacher}>
              <h2>Add teacher</h2>
              <label>Teacher code<input value={teacherCode} onChange={e => setTeacherCode(e.target.value)} placeholder="e.g. T-104" required /></label>
              <label>Full name<input value={teacherName} onChange={e => setTeacherName(e.target.value)} placeholder="Faculty full name" required /></label>
              <button type="submit" className="primary-button" disabled={busy}>Create teacher</button>
            </form>
          )}
          <div className="attendance-card">
            <h2>Faculty directory</h2>
            {!teachers.length ? <div className="empty-state">No teachers configured.</div> : (
              <ul className="setup-list">{teachers.map(t => <li key={t.id}><strong>{t.teacherCode}</strong><span>{t.fullName}</span></li>)}</ul>
            )}
          </div>
        </div>
      )}

      {!loading && tab === 'subjects' && (
        <div className="setup-grid">
          {isAdmin && (
            <form className="attendance-card setup-form" onSubmit={handleAddSubject}>
              <h2>Add subject</h2>
              <label>Branch<select value={subjectBranchId} onChange={e => setSubjectBranchId(e.target.value)} required>{branches.map(b => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}</select></label>
              <label>Subject code<input value={subjectCode} onChange={e => setSubjectCode(e.target.value)} placeholder="e.g. CM-401" required /></label>
              <label>Subject name<input value={subjectName} onChange={e => setSubjectName(e.target.value)} placeholder="e.g. Operating Systems" required /></label>
              <label>Type<select value={subjectType} onChange={e => setSubjectType(e.target.value as 'THEORY' | 'PRACTICAL')}><option value="THEORY">THEORY</option><option value="PRACTICAL">PRACTICAL</option></select></label>
              <button type="submit" className="primary-button" disabled={busy || !subjectBranchId}>Create subject</button>
            </form>
          )}
          <div className="attendance-card">
            <h2>Subjects</h2>
            {!subjects.length ? <div className="empty-state">No subjects configured.</div> : (
              <ul className="setup-list">{subjects.map(s => <li key={s.id}><strong>{s.code} · {s.type}</strong><span>{s.name}</span></li>)}</ul>
            )}
          </div>
        </div>
      )}

      {!loading && tab === 'rooms' && (
        <div className="setup-grid">
          {isAdmin && (
            <form className="attendance-card setup-form" onSubmit={handleAddRoom}>
              <h2>Add room / laboratory</h2>
              <label>Room code<input value={roomCode} onChange={e => setRoomCode(e.target.value)} placeholder="e.g. LAB-2" required /></label>
              <label>Room name<input value={roomName} onChange={e => setRoomName(e.target.value)} placeholder="e.g. Systems Lab" required /></label>
              <label>Type<select value={roomType} onChange={e => setRoomType(e.target.value as 'CLASSROOM' | 'LABORATORY')}><option value="CLASSROOM">CLASSROOM</option><option value="LABORATORY">LABORATORY</option></select></label>
              <label>Capacity<input type="number" min={1} max={500} value={roomCapacity} onChange={e => setRoomCapacity(Number(e.target.value) || 1)} required /></label>
              <button type="submit" className="primary-button" disabled={busy}>Create room</button>
            </form>
          )}
          <div className="attendance-card">
            <h2>Classrooms & Laboratories</h2>
            {!rooms.length ? <div className="empty-state">No rooms configured.</div> : (
              <ul className="setup-list">{rooms.map(r => <li key={r.id}><strong>{r.code} · {r.type}</strong><span>{r.name} (cap. {r.capacity})</span></li>)}</ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
