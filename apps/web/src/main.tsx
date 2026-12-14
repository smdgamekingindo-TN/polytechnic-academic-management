import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import ReactDOM from 'react-dom/client';
import {
  signIn, signOut, configureAuthSessionHandler, listBranches, listSections, listTimetables, getTimetable,
  createTimetableDraft, generateTimetable, transitionTimetable,
  type AuthSession, type Branch, type Section, type TimetableSummary, type TimetableDetail,
} from './api';
import './styles.css';
import { AttendancePanel } from './AttendancePanel';
import { MarksPanel } from './MarksPanel';
import { ReportsPanel } from './ReportsPanel';
import { AiSettingsPanel } from './AiSettingsPanel';
import { CollegeSetupPanel } from './CollegeSetupPanel';
import { AppShell, type WorkspaceView } from './components/AppShell';

const DAY_NAMES: Record<number, string> = { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday', 7: 'Sunday' };
const timeLabel = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

function App(): React.JSX.Element {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<WorkspaceView>('home');
  const [branches, setBranches] = useState<Branch[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [versions, setVersions] = useState<TimetableSummary[]>([]);
  const [detail, setDetail] = useState<TimetableDetail | null>(null);
  const [branchId, setBranchId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [timetableId, setTimetableId] = useState('');
  const [loading, setLoading] = useState(false);
  const [timetableBusy, setTimetableBusy] = useState(false);
  const [timetableNotice, setTimetableNotice] = useState('');
  const [timetableError, setTimetableError] = useState('');
  const sessionRef = useRef<AuthSession | null>(null);
  sessionRef.current = session;

  useEffect(() => {
    configureAuthSessionHandler({
      getSession: () => sessionRef.current,
      onSessionRefreshed: (next) => {
        sessionRef.current = next;
        setSession(next);
      },
      onSessionExpired: () => {
        sessionRef.current = null;
        setSession(null);
        setView('home');
        setDetail(null);
        setError('Your session expired. Sign in again.');
      },
    });
    return () => configureAuthSessionHandler(null);
  }, []);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setBusy(true);
    try { setSession(await signIn(email.trim(), password)); setPassword(''); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to sign in. Try again.'); }
    finally { setBusy(false); }
  }
  async function handleLogout() {
    if (!session) return;
    setBusy(true);
    try { await signOut(session.refreshToken); } catch { /* Clear the local session even if offline. */ }
    finally { setSession(null); setPassword(''); setView('home'); setDetail(null); setBusy(false); }
  }

  const isManager = session?.user.role === 'ADMIN' || session?.user.role === 'HOD';

  async function reloadBranches() {
    if (!session) return;
    const items = await listBranches(session.accessToken);
    setBranches(items);
    if (!branchId && items.length) setBranchId(items[0].id);
  }

  async function reloadTimetableVersions(targetId?: string) {
    if (!session || !sectionId) return;
    const items = await listTimetables(session.accessToken, sectionId);
    setVersions(items);
    const nextId = targetId ?? timetableId;
    if (nextId && items.some(item => item.id === nextId)) {
      setTimetableId(nextId);
      setDetail(await getTimetable(session.accessToken, nextId));
    } else if (items[0]) {
      setTimetableId(items[0].id);
    }
  }

  async function handleCreateDraft() {
    if (!session || !sectionId) return;
    setTimetableBusy(true); setTimetableError(''); setTimetableNotice('');
    try {
      const created = await createTimetableDraft(session.accessToken, sectionId);
      await reloadTimetableVersions(created.id);
      setTimetableNotice(`Created draft version v${created.version}.`);
    } catch (reason) {
      setTimetableError(reason instanceof Error ? reason.message : 'Unable to create draft.');
    } finally { setTimetableBusy(false); }
  }

  async function handleGenerateTimetable() {
    if (!session || !timetableId) return;
    setTimetableBusy(true); setTimetableError(''); setTimetableNotice('');
    try {
      const result = await generateTimetable(session.accessToken, timetableId);
      await reloadTimetableVersions(timetableId);
      setTimetableNotice(`Generated ${result.entryCount} periods (${result.searchNodes} search nodes).`);
    } catch (reason) {
      setTimetableError(reason instanceof Error ? reason.message : 'Unable to generate timetable.');
    } finally { setTimetableBusy(false); }
  }

  async function handleTransitionTimetable(action: 'PUBLISH' | 'ARCHIVE') {
    if (!session || !timetableId) return;
    setTimetableBusy(true); setTimetableError(''); setTimetableNotice('');
    try {
      const updated = await transitionTimetable(session.accessToken, timetableId, action);
      await reloadTimetableVersions(updated.id);
      setTimetableNotice(`Timetable status updated to ${updated.status}.`);
    } catch (reason) {
      setTimetableError(reason instanceof Error ? reason.message : 'Unable to update timetable status.');
    } finally { setTimetableBusy(false); }
  }

  useEffect(() => {
    if (!session) return;
    let active = true;
    listBranches(session.accessToken).then(items => {
      if (!active) return;
      setBranches(items);
      if (items.length) setBranchId(items[0].id);
    }).catch(reason => { if (active) setTimetableError(reason instanceof Error ? reason.message : 'Unable to load branches.'); });
    return () => { active = false; };
  }, [session]);

  useEffect(() => {
    if (!session || view !== 'timetable' || !branchId) { setSections([]); setSectionId(''); return; }
    let active = true; setLoading(true); setTimetableError('');
    listSections(session.accessToken, branchId).then(items => {
      if (!active) return;
      setSections(items); setSectionId(items[0]?.id ?? '');
    }).catch(reason => { if (active) setTimetableError(reason instanceof Error ? reason.message : 'Unable to load sections.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [session, view, branchId]);

  useEffect(() => {
    if (!session || view !== 'timetable' || !sectionId) { setVersions([]); setTimetableId(''); setDetail(null); return; }
    let active = true; setLoading(true); setTimetableError(''); setDetail(null);
    listTimetables(session.accessToken, sectionId).then(items => {
      if (!active) return;
      setVersions(items); setTimetableId(items[0]?.id ?? '');
    }).catch(reason => { if (active) setTimetableError(reason instanceof Error ? reason.message : 'Unable to load timetable versions.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [session, view, sectionId]);

  useEffect(() => {
    if (!session || view !== 'timetable' || !timetableId) { setDetail(null); return; }
    let active = true; setLoading(true); setTimetableError('');
    getTimetable(session.accessToken, timetableId).then(value => { if (active) setDetail(value); })
      .catch(reason => { if (active) setTimetableError(reason instanceof Error ? reason.message : 'Unable to load timetable.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [session, view, timetableId]);

  const entriesByCell = useMemo(() => {
    const map = new Map<string, TimetableDetail['entries'][number]>();
    detail?.entries.forEach(entry => map.set(`${entry.dayOfWeek}:${entry.periodSlot.id}`, entry));
    return map;
  }, [detail]);

  if (!session) return (
    <main className="auth-layout">
      <section className="auth-aside"><div className="brand-lockup"><span className="brand-mark">P</span><span>PAMS</span></div><div className="aside-copy"><p className="eyebrow">POLYTECHNIC ACADEMIC MANAGEMENT</p><h1>One workspace for your college.</h1><p>Manage academic operations with role-based access for administrators, HODs and teachers.</p></div><span className="aside-foot">Academic workspace</span></section>
      <section className="auth-panel"><form className="login-card" onSubmit={handleLogin}><p className="eyebrow">WELCOME BACK</p><h2>Sign in to PAMS</h2><p className="muted">Use the account provided by your college administrator.</p><label htmlFor="email">Email address</label><input id="email" type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@college.edu" required /><label htmlFor="password">Password</label><input id="password" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} placeholder="Enter your password" required />{error && <p className="form-error" role="alert">{error}</p>}<button className="primary-button" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button><p className="login-note">Access is managed by your college. There is no public sign-up.</p></form></section>
    </main>
  );

  return (
    <AppShell
      view={view}
      onSelectView={setView}
      userFullName={session.user.fullName}
      userRole={session.user.role}
      busy={busy}
      onLogout={handleLogout}
    >
      {view === 'settings' && session.user.role === 'ADMIN' ? <AiSettingsPanel session={session} /> : view === 'setup' && isManager ? <CollegeSetupPanel session={session} branches={branches} onBranchesChanged={reloadBranches} /> : view === 'reports' ? <ReportsPanel session={session} branches={branches} /> : view === 'attendance' ? <AttendancePanel session={session} branches={branches} /> : view === 'marks' ? <MarksPanel session={session} /> : view === 'home' ? <>
        <section className="welcome"><p className="eyebrow">YOUR WORKSPACE</p><h1>Welcome, {session.user.fullName.split(' ')[0]}.</h1><p className="intro">You are signed in as {session.user.role.toLowerCase()}. Choose a module to continue.</p></section>
        <section className="module-grid" aria-label="PAMS modules">
          {isManager ? <button className="module-card module-action" onClick={() => setView('setup')}><span>01</span><h2>College setup</h2><p>Branches, academic years, teachers, subjects and rooms.</p><small>Open college setup →</small></button> : <article className="module-card"><span>01</span><h2>College setup</h2><p>Branches, semesters, sections, students and staff.</p><small>Admin / HOD workspace</small></article>}
          <button className="module-card module-action" onClick={() => setView('timetable')}><span>02</span><h2>Timetable</h2><p>View complete weekly theory and practical schedules.</p><small>Open weekly timetable →</small></button>
          <article className="module-card"><span>03</span><h2>Question papers</h2><p>Prepare papers and review Course Outcome mapping.</p><small>Planned module</small></article>
          <button className="module-card module-action" onClick={() => setView('marks')}><span>04</span><h2>Marks</h2><p>Create assessments, enter student marks and finalize completed records.</p><small>Open marks workspace →</small></button>
          <button className="module-card module-action" onClick={() => setView('attendance')}><span>05</span><h2>Attendance</h2><p>Record class attendance and review authorized corrections.</p><small>Open attendance →</small></button>
          <button className="module-card module-action" onClick={() => setView('reports')}><span>06</span><h2>Reports</h2><p>Explore attendance summary and shortage reports.</p><small>Open reports →</small></button>
        </section>
      </> : <>
        <section className="page-heading"><div><p className="eyebrow">ACADEMIC SCHEDULE</p><h1>Weekly timetable</h1><p className="intro">Select a branch, section and timetable version to view its complete weekly schedule.</p><div className="timetable-actions">{isManager && <><button className="secondary-button" onClick={handleCreateDraft} disabled={timetableBusy || !sectionId}>{timetableBusy ? "Working…" : "Create draft"}</button><button className="secondary-button" onClick={handleGenerateTimetable} disabled={timetableBusy || !timetableId || detail?.status !== "DRAFT"}>Generate timetable</button>{detail?.status === "DRAFT" && <button className="primary-button" onClick={() => handleTransitionTimetable("PUBLISH")} disabled={timetableBusy}>Publish</button>}{detail?.status === "PUBLISHED" && <button className="secondary-button" onClick={() => handleTransitionTimetable("ARCHIVE")} disabled={timetableBusy}>Archive</button>}</>}</div></div><button className="secondary-button print-button" onClick={() => window.print()} disabled={!detail}>Print / Save PDF</button></section>
        <section className="filters" aria-label="Timetable filters">
          <label>Branch<select value={branchId} onChange={event => setBranchId(event.target.value)}><option value="">Select branch</option>{branches.map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
          <label>Section<select value={sectionId} onChange={event => setSectionId(event.target.value)}><option value="">Select section</option>{sections.map(item => <option key={item.id} value={item.id}>Year {item.yearOfStudy} · {item.name}</option>)}</select></label>
          <label>Version<select value={timetableId} onChange={event => setTimetableId(event.target.value)}><option value="">Select version</option>{versions.map(item => <option key={item.id} value={item.id}>v{item.version} · {item.status}{item.name ? ` · ${item.name}` : ''}</option>)}</select></label>
        </section>
        {timetableNotice && <p className="attendance-notice" role="status">{timetableNotice}</p>}
        {timetableError && <p className="form-error" role="alert">{timetableError}</p>}
        {loading && <div className="empty-state">Loading timetable…</div>}
        {!loading && !timetableError && !branches.length && <div className="empty-state">No branches are available in your account scope.</div>}
        {!loading && !timetableError && branches.length > 0 && !sections.length && branchId && <div className="empty-state">No sections are configured for this branch.</div>}
        {!loading && !timetableError && sections.length > 0 && !versions.length && <div className="empty-state">No timetable versions exist for this section yet.</div>}
        {!loading && detail && <section className="timetable-sheet" id="timetable-print">
          <div className="sheet-header"><div><p className="eyebrow">{detail.section.branch.code} · {detail.section.branch.name}</p><h2>{detail.section.name} · Year {detail.section.yearOfStudy}</h2><p>{detail.section.semester.name ?? `Semester ${detail.section.semester.number}`} · {detail.section.semester.academicYear.name}</p></div><div className={`status-pill status-${detail.status.toLowerCase()}`}>{detail.status}</div></div>
          <div className="schedule-scroll"><table className="schedule-table"><thead><tr><th>Period</th>{detail.weeklySchedule.workingDays.map(day => <th key={day}>{DAY_NAMES[day] ?? `Day ${day}`}</th>)}</tr></thead><tbody>{detail.weeklySchedule.periodSlots.map(slot => <tr key={slot.id}><th className="period-heading"><strong>{slot.label}</strong><small>{timeLabel(slot.startsAtMinute)} – {timeLabel(slot.endsAtMinute)}</small></th>{detail.weeklySchedule.workingDays.map(day => {
            const entry = entriesByCell.get(`${day}:${slot.id}`);
            if (slot.type === 'BREAK') return <td className="break-cell" key={day}><span>BREAK</span></td>;
            return <td key={day}>{entry ? <div className={`class-block ${entry.sessionType.toLowerCase()}`}><strong>{entry.teachingAssignment.subject.code}</strong><span>{entry.teachingAssignment.subject.name}</span><small>{entry.sessionType} · {entry.teachingAssignment.teacher.fullName}</small><small>{entry.room.code} · {entry.room.name}</small></div> : <span className="free-cell">—</span>}</td>;
          })}</tr>)}</tbody></table></div>
          <div className="sheet-footer"><span>{detail.entries.length} scheduled periods</span><span>Version {detail.version} · {detail.status}</span></div>
        </section>}
      </>}
    </AppShell>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
