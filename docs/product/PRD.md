# Product Requirements Document (PRD)

**Product:** Polytechnic Academic Management System (PAMS)  
**Status:** Draft for college review  
**Version:** 0.1  
**Primary client:** Android application  
**Operating model:** Offline-first with online synchronization

## 1. Problem statement

The college needs one system to maintain academic structure and records, create weekly timetables, prepare question papers with CO mapping, record marks and attendance, and generate academic reports. The system must remain useful when classroom internet access is unreliable.

## 2. Goals

1. Centralize academic records across branches, academic years, semesters and sections.
2. Allow authorized staff to perform essential work offline.
3. Synchronize offline changes safely when connectivity returns.
4. Reduce timetable conflicts and manual calculation errors.
5. Support auditable attendance and marks workflows.
6. Generate consistent academic and CO performance reports.

## 3. Non-goals for the initial release

- Student self-service login or student mobile app.
- Fee collection, payroll or full ERP functionality.
- Continuous video surveillance or background camera recording.
- Fully autonomous approval of marks, attendance corrections or AI-generated question papers.
- Microservices architecture.

## 4. Users and permissions

| Role | Initial responsibilities |
|---|---|
| Admin | Configure college structure, users, academic years, subjects, rooms, global rules and access |
| HOD | Manage department records, review department timetable/marks/attendance and reports |
| Teacher | View assigned classes/subjects, record attendance and marks, prepare question papers |

Permissions must be enforced by the API, not only hidden in the app UI. HOD scope should be limited to authorized departments. Teacher scope should be limited to assigned classes and subjects unless explicitly delegated.

## 5. Functional requirements

### FR-01 College information setup
- Maintain branches and branch codes.
- Configure academic years, years, semesters and sections.
- Maintain student PIN/roll number, name and class assignment.
- Maintain teacher identity, department and subject assignments.
- Maintain subjects, codes, theory/practical type and assigned faculty.
- Maintain classrooms/labs, capacity and equipment.
- Configure working days, period slots, breaks and academic calendar.

### FR-02 Automatic weekly timetable
- Generate one combined weekly timetable per branch/year/semester/section, with theory and lab periods together.
- Support required theory periods, practical periods and consecutive lab duration.
- Check teacher, section, room and lab conflicts.
- Respect room capacity, equipment and availability.
- Allow authorized review, adjustment, regeneration and publication.
- Preserve published versions and record who changed them.

### FR-03 Question paper generation and CO mapping
- Select branch, semester and subject.
- Enter or upload syllabus/unit topics.
- Configure exam pattern, question types and marks.
- Support MCQ, short-answer and long-answer questions.
- Suggest questions and CO mapping from configured outcomes.
- Require teacher review/edit and authorized approval before final export.
- Export printable/downloadable paper.

### FR-04 Marks management
- Support configured examination types, including mid, internal, practical and external as applicable.
- Enter question-wise marks where CO analysis is required, or totals where permitted.
- Validate maximum marks and missing/invalid entries.
- Apply college-approved calculation rules; do not hard-code unverified formulas.
- Calculate subject/exam totals and CO performance when question-to-CO mapping and question-wise marks exist.
- Support review, finalization, correction reason and audit history.

### FR-05 Attendance management
- Select class, subject, date and attendance session.
- Load the roster from local storage when offline.
- Support manual attendance as a fallback and correction path.
- Proposed biometric mode: teacher starts a live camera scan and moves the phone across the classroom; multiple faces can be detected and matched during the session.
- Store recognition as a provisional attendance candidate until teacher review and submission.
- Prevent duplicate attendance events for the same student/session.
- Do not automatically mark a student absent merely because the face was not recognized.
- Calculate classes conducted, attended and attendance percentage using college-configured rules.
- Identify attendance shortage using the configured threshold.
- Record corrections with actor, timestamp and reason.

### FR-06 Reports and analytics
- Weekly timetable by branch/semester/section.
- Student and academic detail reports.
- Daily, monthly, subject-wise and overall attendance reports.
- Student-wise and subject-wise marks/results.
- CO-wise performance and attainment reports when source data supports it.
- Filters for branch, academic year, semester, section, subject, exam and student.
- PDF/Excel export and print support.

## 6. Proposed enhancements (not baseline commitments)

- Faculty dashboard and workload view.
- Notice/circular board and push notifications.
- Syllabus completion tracker.
- Assignment management.
- Laboratory inventory and maintenance.
- Faculty leave and substitution workflow.
- Backlog and academic progression tracking.
- Academic audit dashboard.

Each enhancement requires stakeholder prioritization before implementation.

## 7. Offline and synchronization requirements

- Core class roster, timetable, attendance and assigned subject data must be cached for authorized users.
- Attendance and marks drafts must persist locally before the UI reports a successful save.
- Every offline mutation must have a globally unique operation ID and idempotency key.
- Pending changes must survive app restarts and device reboots.
- Sync must retry safely and expose pending, synced and conflict states.
- Conflicts must be surfaced for review; no silent last-write-wins for attendance or marks.
- Server authorization and validation remain authoritative.

## 8. Non-functional requirements

- Security: TLS in transit, encryption at rest where supported, secure token storage, least privilege and audit logging.
- Reliability: no loss of locally confirmed attendance/marks due to transient network failure or app restart.
- Performance: camera inference must be throttled and tested on the college's actual Android devices.
- Accessibility: usable text sizes, clear status labels and non-biometric fallback.
- Maintainability: typed API contracts, automated tests, documented migrations and modular code.
- Observability: structured server logs, sync diagnostics and crash reporting without logging biometric templates or unnecessary personal data.

## 9. Acceptance criteria for first release

1. Admin can configure branches, academic years, semesters, sections, students, teachers, subjects and facilities.
2. A teacher can view assigned classes and timetable offline after a successful initial sync.
3. A teacher can record and save attendance offline, close/reopen the app, and retain the records.
4. Pending attendance synchronizes after connectivity returns without creating duplicates.
5. Conflicting edits are flagged for review.
6. Marks are validated against configured maximums and changes are audited.
7. Reports can be filtered and exported.
8. Role permissions are enforced by the backend.
9. Biometric attendance is not enabled in production until privacy/legal approval, enrollment controls, liveness evaluation and fallback procedures are signed off.

## 10. Open questions requiring college decisions

- Exact internal/external marks formulas and pass rules.
- Attendance threshold and how cancelled/combined periods are counted.
- Whether attendance sessions are per subject period and whether multiple sessions per subject/day are allowed.
- Whether the college will provide a dedicated scanning phone or teachers use personal phones.
- Which student data fields are mandatory and who can edit them.
- Whether Principal, office staff or lab assistants need additional roles.
- Biometric lawful basis/consent, under-18 student process, retention period, deletion process and non-biometric alternative.
- Hosting budget, data residency expectations, backup RPO/RTO and support ownership.
