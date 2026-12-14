# Product Requirements Document (PRD)

**Product:** Polytechnic Academic Management System (PAMS)  
**Status:** Draft for college review  
**Version:** 0.2  
**Clients:** Android application + web management application  
**Operating model:** Shared backend; offline-first Android workflows with online web management

## 1. Problem statement

The college needs one system to maintain academic structure and records, create weekly timetables, prepare question papers with CO mapping, record marks and attendance, and generate academic reports. The system must remain useful when classroom internet access is unreliable while providing an efficient browser-based workspace for administrative and departmental management.

## 2. Product delivery model

PAMS will provide two clients backed by one API and one central database:

- **Android application (Flutter + Dart):** teacher-focused classroom workflows, including attendance, marks entry and access to assigned timetable/classes. Essential assigned data and supported work must remain available offline and synchronize safely when connectivity returns.
- **Web application (React + TypeScript):** Admin/HOD management workspace for college configuration, bulk data operations, timetable planning/review, academic oversight and reports. Teachers may also use the web client for supported preparation and review workflows.
- **Shared backend (Node.js + TypeScript + Express):** one authoritative API, authorization model, business rules and audit trail for both clients.

The web client is online-first in the initial release. Do not promise browser offline mutation or background synchronization until separately designed and tested. The Android client owns the initial offline-first classroom requirement.

## 3. Goals

1. Centralize academic records across branches, academic years, semesters and sections.
2. Give Admin/HOD an efficient browser-based management workspace.
3. Give teachers an Android workflow optimized for classroom use.
4. Allow authorized Android users to perform essential work offline.
5. Synchronize offline changes safely when connectivity returns.
6. Reduce timetable conflicts and manual calculation errors.
7. Support auditable attendance and marks workflows.
8. Generate consistent academic and CO performance reports.

## 4. Non-goals for the initial release

- Student self-service login or student mobile app.
- Fee collection, payroll or full ERP functionality.
- Face recognition, biometric enrollment or camera-based attendance.
- Fully autonomous approval of marks, attendance corrections or AI-generated question papers.
- Microservices architecture.
- Guaranteed offline editing from the web client.

## 5. Users and permissions

| Role | Initial responsibilities | Primary client |
|---|---|---|
| Admin | Configure college structure, users, academic years, subjects, rooms, global rules and access; perform bulk imports and system-level oversight | Web |
| HOD | Manage authorized department records, review department timetable/marks/attendance and reports | Web |
| Teacher | View assigned classes/subjects, record attendance and marks, prepare question papers, review assigned academic information | Android; selected workflows on web |

The client preference is a workflow choice, not an authorization boundary. The API must enforce permissions for every operation regardless of whether it comes from Android or web. HOD scope must be limited to authorized departments. Teacher scope must be limited to assigned classes and subjects unless explicitly delegated. Student login is not part of the initial scope.

## 6. Functional requirements

### FR-01 College information setup
- Maintain branches and branch codes.
- Configure academic years, years, semesters and sections.
- Maintain student PIN/roll number, name and class assignment.
- Maintain teacher identity, department and subject assignments.
- Maintain subjects, codes, theory/practical type and assigned faculty.
- Maintain classrooms/labs, capacity and equipment.
- Configure working days, period slots, breaks and academic calendar.
- Provide web-based bulk import with preview, validation, error reporting and confirmation before records are committed.

### FR-02 Automatic weekly timetable
- Generate one combined weekly timetable per branch/year/semester/section, with theory and lab periods together.
- The Android generator must run from locally cached constraints and report unscheduled requirements and conflicts without a network request.
- Support required theory periods, practical periods and consecutive lab duration.
- Check teacher, section, room and lab conflicts.
- Respect room capacity, equipment and availability.
- Allow authorized review, adjustment, regeneration and publication.
- Preserve published versions and record who changed them.
- Provide timetable generation, review and administration in the web client; provide assigned/published timetable access in Android.

### FR-03 Question paper generation and CO mapping
- Select branch, semester and subject.
- Enter or upload syllabus/unit topics.
- Configure exam pattern, question types and marks.
- Support MCQ, short-answer and long-answer questions.
- Generate papers offline from the locally stored question bank, syllabus, blueprint and CO mapping.
- Suggest questions and CO mapping from configured outcomes.
- Require teacher review/edit and authorized approval before final export.
- Export printable/downloadable paper.
- Support teacher preparation/review in either client where practical; use the shared API for authoritative storage and approval.

### FR-04 Marks management
- Support configured examination types, including mid, internal, practical and external as applicable.
- Enter question-wise marks where CO analysis is required, or totals where permitted.
- Validate maximum marks and missing/invalid entries.
- Apply college-approved calculation rules; do not hard-code unverified formulas.
- Calculate subject/exam totals and CO performance when question-to-CO mapping and question-wise marks exist.
- Provide a standalone offline marks calculator for totals, percentages, averages and configured weighted formulas; do not invent college-specific rules.
- Support review, finalization, correction reason and audit history.
- Android must support assigned marks entry offline where enabled; web supports online review, administration and reporting.

### FR-05 Attendance management
- Select class, subject, date and attendance session.
- Load the roster from local storage when offline in Android.
- Support manual attendance as a fallback and correction path.
- Attendance is teacher-controlled and manual; no face recognition or biometric processing is included.
- Prevent duplicate attendance events for the same student/session.
- Calculate classes conducted, attended and attendance percentage using college-configured rules.
- Provide an offline attendance calculator for percentage, shortage, required classes to reach a target and allowable absences.
- Identify attendance shortage using the configured threshold.
- Record corrections with actor, timestamp and reason.
- Android is the primary classroom attendance client; web supports authorized review and correction workflows.

### FR-06 Reports and analytics
- Weekly timetable by branch/semester/section.
- Student and academic detail reports.
- Daily, monthly, subject-wise and overall attendance reports.
- Student-wise and subject-wise marks/results.
- CO-wise performance and attainment reports when source data supports it.
- Filters for branch, academic year, semester, section, subject, exam and student.
- PDF/Excel export and print support.
- Provide comprehensive report filtering and export through the web client; Android may expose relevant compact summaries.

## 7. Proposed enhancements (not baseline commitments)

See [Offline Academic Toolkit](OFFLINE_ACADEMIC_TOOLKIT.md) for the calculator, paper generator, timetable generator, practical/lab allocator and common college utilities. These tools must work from local data without internet.

- Faculty dashboard and workload view.
- Notice/circular board and push notifications.
- Syllabus completion tracker.
- Assignment management.
- Laboratory inventory and maintenance.
- Faculty leave and substitution workflow.
- Backlog and academic progression tracking.
- Academic audit dashboard.

Each enhancement requires stakeholder prioritization before implementation.

## 8. Offline and synchronization requirements

- Core class roster, timetable, attendance and assigned subject data must be cached for authorized Android users.
- Attendance and marks drafts must persist locally before the Android UI reports a successful save.
- Every offline mutation must have a globally unique operation ID and idempotency key.
- Pending changes must survive app restarts and device reboots.
- Sync must retry safely and expose pending, synced and conflict states.
- Conflicts must be surfaced for review; no silent last-write-wins for attendance or marks.
- Server authorization and validation remain authoritative.
- Web workflows are online-first for the initial release. Any future browser offline support requires a separate design decision and acceptance criteria.

## 9. Non-functional requirements

- Security: TLS in transit, encryption at rest where supported, secure token storage, least privilege and audit logging.
- Reliability: no loss of locally confirmed Android attendance/marks due to transient network failure or app restart.
- Performance: local generation must remain responsive on supported Android devices and handle large rosters/question banks.
- Accessibility: usable text sizes, clear status labels and clear offline/stale-data indicators.
- Maintainability: typed API contracts, automated tests, documented migrations and modular code.
- Observability: structured server logs, sync diagnostics and crash reporting without logging unnecessary personal data.
- Consistency: both clients must use the same API contracts and server-side business rules; do not duplicate authoritative business logic in client-only code.

## 10. Acceptance criteria for first release

1. Admin can configure branches, academic years, semesters, sections, students, teachers, subjects and facilities through the web client.
2. Authorized bulk imports provide a preview and row-level validation before committing.
3. HOD can review authorized department data, timetables, marks, attendance and reports through the web client.
4. A teacher can view assigned classes and timetable offline in Android after a successful initial sync.
5. A teacher can record and save attendance offline, close/reopen the app, and retain the records.
6. Pending attendance synchronizes after connectivity returns without creating duplicates.
7. Conflicting edits are flagged for review.
8. Marks are validated against configured maximums and changes are audited.
9. Reports can be filtered and exported through the web client.
10. Role permissions are enforced by the backend for requests from both clients.
11. Core calculators and generators work in airplane mode using local data; optional synchronization resumes safely when connectivity returns.

## 11. Open questions requiring college decisions

- Exact internal/external marks formulas and pass rules.
- Attendance threshold and how cancelled/combined periods are counted.
- Whether attendance sessions are per subject period and whether multiple sessions per subject/day are allowed.
- Whether the college will provide a dedicated scanning phone or teachers use personal phones.
- Which student data fields are mandatory and who can edit them.
- Whether Principal, office staff or lab assistants need additional roles.
- Hosting budget, data residency expectations, backup RPO/RTO and support ownership.
- Whether teachers need full question-paper authoring and marks review in the web client, Android client, or both.
- Whether the college requires web access on a local intranet when internet is unavailable.
