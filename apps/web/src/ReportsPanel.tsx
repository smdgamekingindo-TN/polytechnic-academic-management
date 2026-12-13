import { useEffect, useState } from 'react';
import {
  listSections,
  getAttendanceSummaryReport,
  type AuthSession,
  type Branch,
  type Section,
  type AttendanceSummaryReport,
} from './api';

type Props = { session: AuthSession; branches: Branch[] };

export function buildAttendanceReportCsv(report: AttendanceSummaryReport): string {
  const escape = (value: string | number) => {
    const text = String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const header = ['PIN', 'Student Name', 'Conducted', 'Present', 'Absent', 'Percentage', 'Status'];
  const rows = report.students.map(row => [
    row.pin,
    row.fullName,
    row.conductedSessions,
    row.presentSessions,
    row.absentSessions,
    `${row.attendancePercentage.toFixed(2)}%`,
    row.isShortage ? 'Shortage' : 'Regular',
  ]);
  return [header, ...rows].map(cols => cols.map(escape).join(',')).join('\n');
}

export function ReportsPanel({ session, branches }: Props): React.JSX.Element {
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');
  const [sections, setSections] = useState<Section[]>([]);
  const [sectionId, setSectionId] = useState('');
  const [threshold, setThreshold] = useState(75);
  const [report, setReport] = useState<AttendanceSummaryReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!branchId && branches.length > 0) setBranchId(branches[0].id);
  }, [branches, branchId]);

  useEffect(() => {
    if (!branchId) { setSections([]); setSectionId(''); return; }
    let active = true;
    listSections(session.accessToken, branchId)
      .then(items => {
        if (!active) return;
        setSections(items);
        setSectionId(items[0]?.id ?? '');
      })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load sections.');
      });
    return () => { active = false; };
  }, [session, branchId]);

  useEffect(() => {
    if (!sectionId) { setReport(null); return; }
    let active = true;
    setLoading(true);
    setError('');
    getAttendanceSummaryReport(session.accessToken, sectionId, threshold)
      .then(data => { if (active) setReport(data); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load report.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [session, sectionId, threshold]);

  function downloadCsv() {
    if (!report) return;
    const csv = buildAttendanceReportCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance-summary-${report.section.branch.code}-${report.section.name}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="attendance-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">REPORTS & ANALYTICS</p>
          <h1>Attendance summary</h1>
          <p className="intro">Reconciled attendance percentages and shortage identification from recorded class registers.</p>
        </div>
        <div className="report-actions">
          <button type="button" className="secondary-button" onClick={downloadCsv} disabled={!report || !report.students.length}>
            Export CSV
          </button>
          <button type="button" className="secondary-button" onClick={() => window.print()} disabled={!report}>
            Print
          </button>
        </div>
      </div>

      <section className="filters" aria-label="Report filters">
        <label>
          Branch
          <select value={branchId} onChange={e => setBranchId(e.target.value)}>
            <option value="">Select branch</option>
            {branches.map(b => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
          </select>
        </label>
        <label>
          Section
          <select value={sectionId} onChange={e => setSectionId(e.target.value)}>
            <option value="">Select section</option>
            {sections.map(s => <option key={s.id} value={s.id}>Year {s.yearOfStudy} · {s.name}</option>)}
          </select>
        </label>
        <label>
          Shortage threshold (%)
          <input
            type="number"
            min={0}
            max={100}
            value={threshold}
            onChange={e => setThreshold(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
          />
        </label>
      </section>

      {error && <p className="form-error attendance-message" role="alert">{error}</p>}
      {loading && <div className="empty-state">Loading attendance report…</div>}
      {!loading && !error && report && (
        <>
          <div className="report-kpis">
            <div className="kpi-card"><span>Total students</span><strong>{report.totalStudents}</strong></div>
            <div className="kpi-card"><span>Recorded sessions</span><strong>{report.totalSessions}</strong></div>
            <div className="kpi-card"><span>Shortage (&lt; {report.threshold}%)</span><strong>{report.shortageCount}</strong></div>
          </div>
          {!report.students.length ? (
            <div className="empty-state">No students are enrolled in this section.</div>
          ) : (
            <div className="timetable-sheet">
              <div className="schedule-scroll">
                <table className="report-table">
                  <thead>
                    <tr>
                      <th>PIN</th>
                      <th>Student</th>
                      <th>Conducted</th>
                      <th>Present</th>
                      <th>Absent</th>
                      <th>Percentage</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.students.map(row => (
                      <tr key={row.studentId}>
                        <td>{row.pin}</td>
                        <td><strong>{row.fullName}</strong></td>
                        <td>{row.conductedSessions}</td>
                        <td>{row.presentSessions}</td>
                        <td>{row.absentSessions}</td>
                        <td>{row.attendancePercentage.toFixed(2)}%</td>
                        <td>
                          <span className={row.isShortage ? 'status-pill status-shortage' : 'status-pill status-published'}>
                            {row.isShortage ? 'SHORTAGE' : 'REGULAR'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
