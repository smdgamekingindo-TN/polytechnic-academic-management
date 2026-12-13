import { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  importStudents, importTeachers, listAcademicYears, listSections,
  type AcademicYear, type AuthSession, type Branch, type BulkImportResult, type Section,
} from './api';

type Props = { session: AuthSession; branches: Branch[] };
type Kind = 'students' | 'teachers';
type Row = Record<string, string>;
type Field = 'pin' | 'fullName' | 'teacherCode';
const fields: Record<Kind, Field[]> = { students: ['pin', 'fullName'], teachers: ['teacherCode', 'fullName'] };
const labels: Record<Field, string> = { pin: 'Student PIN', fullName: 'Full name', teacherCode: 'Teacher code' };
const aliases: Record<Field, string[]> = {
  pin: ['pin', 'pinno', 'pin number', 'student pin', 'admission number', 'roll no', 'roll number'],
  fullName: ['name', 'full name', 'student name', 'teacher name', 'staff name'],
  teacherCode: ['teacher code', 'staff code', 'employee id', 'faculty id', 'code'],
};
const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const guessField = (header: string, kind: Kind): Field | '' => {
  const value = normalize(header);
  return fields[kind].find(field => aliases[field].some(alias => normalize(alias) === value)) ?? '';
};

export function CollegeImportPanel({ session, branches }: Props): React.JSX.Element {
  const [kind, setKind] = useState<Kind>('students');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [mapping, setMapping] = useState<Record<string, Field | ''>>({});
  const [fileName, setFileName] = useState('');
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');
  const [sections, setSections] = useState<Section[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [academicYearId, setAcademicYearId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<BulkImportResult | null>(null);

  useEffect(() => {
    let active = true;
    listAcademicYears(session.accessToken).then(items => {
      if (!active) return;
      setYears(items);
      setAcademicYearId(items[0]?.id ?? '');
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load academic years.'); });
    return () => { active = false; };
  }, [session.accessToken]);

  useEffect(() => {
    if (!branchId) { setSections([]); return; }
    let active = true;
    listSections(session.accessToken, branchId).then(items => {
      if (active) setSections(items);
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load sections.'); });
    return () => { active = false; };
  }, [branchId, session.accessToken]);

  const mapped = useMemo(() => rows.map(row => {
    const item: Partial<Record<Field, string>> = {};
    for (const [header, field] of Object.entries(mapping)) {
      if (field) item[field] = row[header] ?? '';
    }
    return item;
  }), [rows, mapping]);

  const validation = useMemo(() => {
    const seen = new Set<string>();
    return mapped.map((row, index) => {
      const identity = kind === 'students' ? row.pin?.trim().toLowerCase() : row.teacherCode?.trim().toLowerCase();
      const messages: string[] = [];
      if (!identity) messages.push(kind === 'students' ? 'PIN is missing' : 'Teacher code is missing');
      if (!row.fullName?.trim() || row.fullName.trim().length < 2) messages.push('Full name is missing');
      if (identity && seen.has(identity)) messages.push('Duplicate value in file');
      if (identity) seen.add(identity);
      return { row, index, messages };
    });
  }, [mapped, kind]);

  const validRows = validation.filter(item => item.messages.length === 0);
  const invalidRows = validation.length - validRows.length;

  async function handleFile(file?: File) {
    if (!file) return;
    setError(''); setResult(null); setRows([]); setHeaders([]); setMapping({});
    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data, { type: 'array', cellDates: false });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!sheet) throw new Error('The workbook has no sheets.');
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: false });
      if (matrix.length < 2) throw new Error('The first sheet must contain a header row and at least one data row.');
      const nextHeaders = matrix[0].map((value, index) => String(value ?? '').trim() || `Column ${index + 1}`);
      const nextRows = matrix.slice(1).filter(values => values.some(value => String(value ?? '').trim())).map(values =>
        Object.fromEntries(nextHeaders.map((header, index) => [header, String(values[index] ?? '').trim()])),
      );
      if (nextRows.length > 500) throw new Error('Maximum 500 records per import. Split larger files into smaller batches.');
      setHeaders(nextHeaders);
      setRows(nextRows);
      setFileName(file.name);
      setMapping(Object.fromEntries(nextHeaders.map(header => [header, guessField(header, kind)])));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to read this file.');
    }
  }

  async function submitImport() {
    setBusy(true); setError(''); setResult(null);
    try {
      const payloadRows = validRows.map(item => item.row);
      const response = kind === 'students'
        ? await importStudents(session.accessToken, {
            academicYearId, sectionId,
            students: payloadRows.map(row => ({ pin: row.pin!.trim(), fullName: row.fullName!.trim() })),
          })
        : await importTeachers(session.accessToken, {
            teachers: payloadRows.map(row => ({ teacherCode: row.teacherCode!.trim(), fullName: row.fullName!.trim() })),
          });
      setResult(response);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Import failed.');
    } finally { setBusy(false); }
  }

  return <div className="attendance-card import-workspace">
    <div className="attendance-card-heading"><div><p className="eyebrow">DATA MIGRATION</p><h2>Bulk import</h2></div></div>
    <p className="intro">Upload an Excel or CSV file, map its columns, inspect the preview, then confirm the import. Existing records are never overwritten.</p>
    <div className="import-toolbar">
      <label>Import type<select value={kind} onChange={event => { setKind(event.target.value as Kind); setMapping(Object.fromEntries(headers.map(header => [header, guessField(header, event.target.value as Kind)]))); setResult(null); }}><option value="students">Students</option><option value="teachers">Teachers</option></select></label>
      <label className="import-file">Excel / CSV file<input type="file" accept=".xlsx,.xls,.csv" onChange={event => handleFile(event.target.files?.[0])} /></label>
    </div>
    {fileName && <p className="muted">Selected: {fileName} · {rows.length} data rows</p>}
    {kind === 'students' && <div className="import-toolbar">
      <label>Academic year<select value={academicYearId} onChange={event => setAcademicYearId(event.target.value)}><option value="">Select academic year</option>{years.map(year => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
      <label>Branch<select value={branchId} onChange={event => { setBranchId(event.target.value); setSectionId(''); }}><option value="">Select branch</option>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}</select></label>
      <label>Section<select value={sectionId} onChange={event => setSectionId(event.target.value)}><option value="">Select section</option>{sections.map(section => <option key={section.id} value={section.id}>Year {section.yearOfStudy} · {section.name}</option>)}</select></label>
    </div>}
    {headers.length > 0 && <>
      <h3>Map file columns</h3>
      <div className="import-mapping">{headers.map(header => <label key={header}>{header}<select value={mapping[header] ?? ''} onChange={event => setMapping(current => ({ ...current, [header]: event.target.value as Field | '' }))}><option value="">Ignore column</option>{fields[kind].map(field => <option key={field} value={field}>{labels[field]}</option>)}</select></label>)}</div>
      <div className="import-summary"><span>{validation.length} rows</span><span>{validRows.length} valid</span><span>{invalidRows} with issues</span></div>
      <div className="schedule-scroll"><table className="report-table"><thead><tr><th>File row</th>{fields[kind].map(field => <th key={field}>{labels[field]}</th>)}<th>Validation</th></tr></thead><tbody>{validation.slice(0, 12).map(item => <tr key={item.index}><td>{item.index + 2}</td>{fields[kind].map(field => <td key={field}>{item.row[field] || '—'}</td>)}<td>{item.messages.length ? item.messages.join('; ') : 'Ready'}</td></tr>)}</tbody></table></div>
      {validation.length > 12 && <p className="muted">Showing first 12 rows. All {validation.length} rows are validated before import.</p>}
      <button className="primary-button" type="button" onClick={submitImport} disabled={busy || !validRows.length || (kind === 'students' && (!academicYearId || !sectionId))}>{busy ? 'Importing…' : `Import ${validRows.length} valid records`}</button>
      {invalidRows > 0 && <p className="attendance-warning">{invalidRows} rows have validation issues and will be skipped. Fix the file and upload again to include them.</p>}
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {result && <div className="import-results" role="status"><strong>Import completed</strong><p>{result.imported} imported · {result.rejected} rejected</p><div className="schedule-scroll"><table className="report-table"><thead><tr><th>Row</th><th>Status</th><th>Details</th></tr></thead><tbody>{result.results.map(item => <tr key={item.row}><td>{item.row}</td><td>{item.status}</td><td>{item.message}</td></tr>)}</tbody></table></div></div>}
  </div>;
}
