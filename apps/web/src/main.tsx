import { useState, type FormEvent } from 'react';
import ReactDOM from 'react-dom/client';
import { signIn, signOut, type AuthSession } from './api';
import './styles.css';

function App(): React.JSX.Element {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const nextSession = await signIn(email.trim(), password);
      setSession(nextSession);
      setPassword('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to sign in. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    if (!session) return;
    setBusy(true);
    try {
      await signOut(session.refreshToken);
    } catch {
      // Clear the local session even if the network is unavailable.
    } finally {
      setSession(null);
      setPassword('');
      setBusy(false);
    }
  }

  if (!session) {
    return (
      <main className="auth-layout">
        <section className="auth-aside">
          <div className="brand-lockup"><span className="brand-mark">P</span><span>PAMS</span></div>
          <div className="aside-copy">
            <p className="eyebrow">POLYTECHNIC ACADEMIC MANAGEMENT</p>
            <h1>One workspace for your college.</h1>
            <p>Manage academic operations with role-based access for administrators, HODs and teachers.</p>
          </div>
          <span className="aside-foot">Academic workspace</span>
        </section>
        <section className="auth-panel">
          <form className="login-card" onSubmit={handleLogin}>
            <p className="eyebrow">WELCOME BACK</p>
            <h2>Sign in to PAMS</h2>
            <p className="muted">Use the account provided by your college administrator.</p>
            <label htmlFor="email">Email address</label>
            <input id="email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@college.edu" required />
            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" required />
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
            <p className="login-note">Access is managed by your college. There is no public sign-up.</p>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main className="workspace">
      <header className="topbar">
        <div className="brand-lockup"><span className="brand-mark small">P</span><div><strong>PAMS</strong><span>College workspace</span></div></div>
        <div className="account-area">
          <div className="account-copy"><strong>{session.user.fullName}</strong><span>{session.user.role}</span></div>
          <button className="secondary-button" type="button" onClick={handleLogout} disabled={busy}>Sign out</button>
        </div>
      </header>
      <section className="welcome">
        <p className="eyebrow">YOUR WORKSPACE</p>
        <h1>Welcome, {session.user.fullName.split(' ')[0]}.</h1>
        <p className="intro">You are signed in as {session.user.role.toLowerCase()}. Your available modules will appear here as each workflow is connected.</p>
      </section>
      <section className="module-grid" aria-label="PAMS modules">
        <article className="module-card"><span>01</span><h2>College setup</h2><p>Branches, semesters, sections, students and staff.</p><small>Management module</small></article>
        <article className="module-card"><span>02</span><h2>Timetable</h2><p>Generate, review and publish weekly theory and lab schedules.</p><small>Backend ready · Web view next</small></article>
        <article className="module-card"><span>03</span><h2>Question papers</h2><p>Prepare papers and review Course Outcome mapping.</p><small>Planned module</small></article>
        <article className="module-card"><span>04</span><h2>Marks</h2><p>Manage examination marks and approved calculations.</p><small>Planned module</small></article>
        <article className="module-card"><span>05</span><h2>Attendance</h2><p>Review class attendance and authorized corrections.</p><small>Planned module</small></article>
        <article className="module-card"><span>06</span><h2>Reports</h2><p>Explore academic, attendance, marks and CO reports.</p><small>Planned module</small></article>
      </section>
      <footer>Signed in · Session credentials are held in memory for this browser tab.</footer>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <App />,
);
