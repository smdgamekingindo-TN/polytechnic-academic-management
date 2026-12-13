import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';

function App(): React.JSX.Element {
  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand-mark">P</div>
        <div>
          <strong>PAMS</strong>
          <span>Polytechnic Academic Management System</span>
        </div>
        <span className="environment">Management portal</span>
      </header>

      <section className="welcome">
        <p className="eyebrow">COLLEGE WORKSPACE</p>
        <h1>Academic management, in one place.</h1>
        <p className="intro">
          Configure college data, manage academic schedules and review
          attendance, marks and reports.
        </p>
      </section>

      <section className="module-grid" aria-label="PAMS modules">
        <article className="module-card"><span>01</span><h2>College setup</h2><p>Branches, semesters, sections, students and staff.</p></article>
        <article className="module-card"><span>02</span><h2>Timetable</h2><p>Generate and publish weekly theory and lab schedules.</p></article>
        <article className="module-card"><span>03</span><h2>Question papers</h2><p>Prepare papers and review Course Outcome mapping.</p></article>
        <article className="module-card"><span>04</span><h2>Marks</h2><p>Manage examination marks and approved calculations.</p></article>
        <article className="module-card"><span>05</span><h2>Attendance</h2><p>Review class attendance and authorized corrections.</p></article>
        <article className="module-card"><span>06</span><h2>Reports</h2><p>Explore academic, attendance, marks and CO reports.</p></article>
      </section>

      <footer>Foundation build · Authentication and data modules are not connected yet.</footer>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>,
);