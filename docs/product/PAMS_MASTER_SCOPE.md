# PAMS — Product Scope and Implementation Blueprint

**Status:** Requirements captured; implementation scope is not yet fully approved. PC framework selected: Flutter Desktop (Windows + Linux).  
**Last updated:** 2026-12-14

> This document records confirmed requirements separately from open questions and proposals. Do not treat an unconfirmed proposal as an approved feature. Do not begin implementation of a feature whose important rules remain unresolved.

## 1. Product direction

PAMS (Polytechnic Academic Management System) will have:
- An Android mobile application.
- A PC desktop application.
- A shared synchronization server and central database.

There is **no web application/dashboard** and no shell-based user interface in the agreed product direction.

### 1.1 Equal feature availability

Mobile and PC must provide the same features, operations and options. Layouts may adapt to screen size and input method, but functionality must not be arbitrarily restricted to one platform.

Both clients must support the agreed academic workflows, including timetable operations, marks, calculators, question-paper generation, shared resources, imports/exports and synchronization.

### 1.2 Online and offline behavior

- Routine academic work should use locally stored data where supported.
- Both clients synchronize shared records through the PAMS server when connected.
- The server handles authentication, authorization, shared data synchronization, conflict handling and audit history.
- **AI question-paper generation is online-only** because it depends on hosted AI inference. Do not promise offline AI generation.
- Users must be able to distinguish locally saved/pending changes from server-synchronized changes.

## 2. High-level architecture

| Component | Agreed direction |
|---|---|
| Android client | Existing Flutter application |
| PC client | Flutter Desktop for Windows and Linux; shares Dart/domain/UI code with Android |
| Backend | Shared API server |
| Central database | PostgreSQL (existing repository direction) |
| Client persistence | Local database for offline-capable workflows |
| AI provider | Google Gemini first |
| AI credentials | Configured centrally by Admin on the server |
| Synchronization | Both clients synchronize through the shared server |

### 2.1 Server responsibilities

- Authentication and session management.
- Role- and college-scoped authorization.
- Central academic data, curriculum/resource metadata.
- Synchronization endpoints and version tracking.
- Duplicate-operation/idempotency protection.
- Conflict detection and recovery; never silently overwrite academic records.
- Audit history for important changes.
- Shared file metadata and access to uploaded documents.
- Secure server-side Gemini credential storage and AI request handling.

### 2.2 AI key security

Only Admin can configure the Gemini API key. Teachers can use the question-paper generator but cannot view or change the secret.

The key must remain server-side. It must not be sent to mobile/desktop clients, included in logs, or stored in ordinary client databases. Provide an AI configuration screen in both clients according to role permissions; only authorized Admin users can configure credentials.

## 3. Roles and permissions

Initial user groups:
- Admin
- HOD
- Teacher

Student and parent access are not confirmed for the initial release.

Confirmed permission rules:
- Admin configures central AI provider credentials.
- Teachers can upload academic resources.
- Teacher uploads are automatically shared with other authorized teachers; no Admin approval is required.
- Teachers generate and review their question-paper drafts.
- HOD approval is optional after teacher review.
- Permissions must be enforced by the server, not merely hidden in the UI.

Detailed permission matrices remain to be specified.

## 4. Curriculum and batch/version management

### 4.1 Curriculum is tied to admission batches

A curriculum version applies to the full diploma duration of the admission batches assigned to it. It is not replaced just because a new academic year or semester begins.

Confirmed examples:

| Curriculum | Admission batches |
|---|---|
| C-23 | 2023, 2024 and 2025 |
| C-26 | 2026, 2027 and 2028 |

These mappings are explicit requirements. Future curriculum versions and their applicable batches must be configurable rather than permanently hard-coded to a three-year assumption.

### 4.2 Curriculum data

A curriculum version should contain or reference:
- Curriculum identifier/name (for example C-23).
- Applicable admission batches.
- Branch/programme.
- Diploma year and semester structure.
- Subject codes and names.
- Units and topics.
- Relevant syllabus documents and source files.

A student's admission batch determines the applicable curriculum. A new curriculum must not overwrite or silently alter the curriculum used by older batches.

### 4.3 C-23 reference

The supplied source is the C-23 Diploma in Computer Engineering curriculum PDF, named c23-DCME-1(2).pdf.

It identifies Curriculum-2023 and states implementation from academic year 2023–24. Its index distinguishes First Year, III, IV, V and VI Semester syllabi. Its rules include examination schemes and question-paper structures.

Use the PDF as a reference for extracting the C-23 structure. Do not assume its rules apply to later curriculum versions without the relevant official source.

## 5. Shared academic resource library

Teachers as well as Admin can upload learning resources.

### 5.1 Resource types

- Official curriculum PDFs.
- Textbooks.
- Teacher notes and study material.
- Additional reference documents.
- Sample/reference question papers and paper-pattern documents.

### 5.2 Sharing behavior

- Teacher uploads become available to other authorized teachers without approval.
- Resources should be discoverable by curriculum, branch, semester, subject, unit/topic and resource type where metadata is available.
- Each resource retains its curriculum and subject association.
- A C-26 resource must not overwrite a C-23 resource.
- Keep uploader and upload/update metadata.
- Admin has resource-management capability, but routine teacher uploads do not require approval.

File-size limits, supported formats, storage provider, retention and deletion policy remain open.

## 6. Marks and academic calculators

The marks calculator already exists in the mobile application. **Do not create a duplicate calculator.** Expand the existing calculator and make it available in both clients.

Desired marks-calculation capabilities discussed:
- Total marks across components/subjects.
- Percentage.
- Weighted percentage when weights are explicitly configured.
- Average.
- Required marks to reach a target.
- Subject-wise and overall performance calculations.
- Grade/pass calculations only when applicable college/curriculum rules are explicitly configured.

The attendance calculator also exists. Preserve it and make the agreed functionality available in both clients.

Boundaries:
- Scratch calculations must not silently modify official marks or attendance.
- Do not invent pass marks, grading formulas, weightages or college rules.
- Where rules differ by curriculum, exam type or subject, use explicit configuration and retain the source/version of the rule.

Exact additional calculator operations and approved formulas remain to be finalized.

## 7. AI question-paper generator

### 7.1 Purpose

Teachers provide the applicable curriculum, textbook/reference materials, selected topics and a question-paper pattern. Gemini uses those inputs to generate a question-paper draft relevant to the selected subject and examination.

Generated questions must be grounded in selected learning materials and topics, not generic unrestricted prompts.

### 7.2 Confirmed requirements

- Gemini is the first AI provider.
- AI generation is online-only.
- Admin centrally configures the Gemini API key on the server.
- Teachers use the generator without seeing the API key.
- Teachers select the applicable curriculum version, batch, branch, semester and subject.
- Teachers select units and individual topics.
- Teachers can supply a reference question-paper pattern/sample.
- Curriculum PDFs, textbooks and teacher-uploaded material can be used as source material.
- There is no question-difficulty selector; do not add Easy/Medium/Hard as a required setting.
- Output is the question paper only. An answer key is not required.
- Teacher reviews and edits the draft.
- HOD approval is optional after teacher review.

### 7.3 Proposed generation workflow

1. Teacher selects curriculum, batch, branch, semester and subject.
2. PAMS loads matching curriculum and shared resources.
3. Teacher selects units and individual topics.
4. Teacher chooses or uploads a reference question-paper pattern.
5. Teacher supplies examination details and paper requirements.
6. PAMS sends relevant source content and instructions to Gemini through the server.
7. Gemini returns a structured question-paper draft.
8. PAMS validates structure and marks totals against supplied requirements.
9. Teacher reviews and edits the draft.
10. Teacher may submit it for HOD approval if that workflow is enabled.

### 7.4 Grounding and validation

- Do not mix subjects or topics from unrelated curriculum versions.
- Do not invent syllabus topics or claim unsupported textbook references.
- Preserve unit/topic traceability for generated questions where possible.
- Validate numbering, section structure, internal choices, duration and total marks against the teacher-supplied pattern.
- A generated draft is not an approved paper until required review is complete.
- Do not generate an answer key unless the scope is explicitly changed.

### 7.5 Question-paper pattern is not finalized

The user will clarify the actual Mid-1/Mid-2 pattern. The C-23 book contains different structures for formative internal assessment and summative end examinations; do not assume they are interchangeable.

The C-23 PDF pages 16–17 describe:
- Formative theory internal assessment: 90 minutes, 40 marks, Part A and Part B.
- Summative theory end examination: 3 hours, 80 marks, Sections A and B.

These are curriculum-source facts, not a final decision that every college mid-exam must use one of those patterns. Confirm the actual examination pattern before implementing it.

## 8. Timetable generator

### 8.1 Purpose

PAMS must **generate new timetables**. The supplied Excel workbook is a reference for the college's timetable layout, workload organization and scheduling conventions. This is not primarily an existing-timetable validation tool.

Reference workbook: FINAL-TIMETABLE -3-12-2026-2.xlsx  
Sheets: TT-19.11.26 and WORK LOAD.

### 8.2 SHIFT means SECTION

In this college's terminology:
- Ist SHIFT means Section 1.
- IInd SHIFT means Section 2.

These are not morning and afternoon time shifts. They are two sections of the same year/semester. Represent them clearly as sections in PAMS, while preserving familiar labels where useful for workbook compatibility.

### 8.3 Timetable structure

Use the supplied workbook as the reference for:
- Weekly timetable layout.
- Day and period organization.
- Year/semester and section grouping.
- Subject allocation.
- Practical/lab blocks.
- Staff workload presentation.

The user stated the period structure is the same across years and semesters and should follow the supplied reference timetable. Avoid inventing separate timing structures for each year/semester. Exact period/break times should be taken from the reference and made configurable for the college.

### 8.4 Workload and teacher assignment rules

The WORK LOAD sheet is the reference for staff and subject workload.

Represent each teaching assignment as:

**Teacher + Subject + Year/Semester + Section + Weekly workload**

Rules:
- A teacher may teach multiple subjects because the branch may have limited staff.
- A teacher may teach only subjects assigned to them for the respective year/semester and section.
- Subjects belong to their curriculum/year/semester; never assign a subject to an unrelated year to fill a timetable slot.
- A teacher must not be scheduled to teach two classes at the same time.
- Weekly workload from the reference determines how many periods must be scheduled.
- Do not invent teacher-subject assignments.
- The supplied workbook's staff workload is the starting reference for the generator.

### 8.5 Practical sessions and constraints

Confirmed scheduling constraints:
- Prevent teacher clashes.
- Prevent room clashes.
- Respect lab availability/capacity/equipment constraints.
- Support consecutive periods for practical sessions.

The generator should report unscheduled requirements and explain constraint failures rather than silently dropping periods.

### 8.6 Proposed timetable workflow

1. Configure academic structure: curriculum, branch, year/semester and sections.
2. Import or enter staff workload/teacher-subject assignments using the supplied workbook structure as reference.
3. Configure working days, periods and breaks using the common college timetable structure.
4. Configure rooms/labs and practical-session requirements.
5. Generate a new timetable.
6. Display conflicts and unscheduled periods with explanations.
7. Allow authorized manual edits and regeneration.
8. Save/version the timetable and synchronize it to both clients.
9. Export the generated timetable to Excel and PDF in a layout familiar to the supplied workbook.

Generation priorities, workload balancing preferences and handling of unavoidable unscheduled periods still need clarification.

## 9. Examination scheduling and optional seating

The examination module focuses on the requirements the user described, not unrelated examination administration features.

### 9.1 Confirmed scope

- Create examination schedules.
- Show the number of students appearing from each class/year/section.
- Provide an optional seating arrangement tool.
- Seating is not mandatory when creating an examination schedule.

### 9.2 Seating behavior

- Teachers choose whether to use seating allocation.
- Teachers choose the seating arrangement; PAMS must not force one fixed pattern.
- Support mixed-year arrangements described by the user:
  - Three groups/areas with one year at each end and another in the center.
  - Two groups/areas with the center left unused.
  - Students seated in rows in a veranda.
- Allow manual adjustment of generated allocations.

Room capacity, seat numbering, student ordering and printable layout rules remain open.

### 9.3 Explicit exclusions

Do not add hall-ticket generation or result-publication workflows to this module based on current requirements.

## 10. Cross-platform experience

- All agreed features and options must exist in both mobile and PC applications.
- Responsive/adaptive UI is allowed; feature restrictions by platform are not.
- Both clients use the shared server and common data contracts.
- Both clients show sync state and handle pending/offline data clearly.
- Shared uploaded resources are accessible from both clients according to authorization.

The PC desktop framework and packaging strategy are not yet finalized.

## 11. Other possible tools — not yet approved

The following were discussed as possible future utilities, but are not all confirmed for the first release:
- Result analysis and academic performance reports.
- Faculty workload reports.
- Syllabus completion tracking.
- Academic calendar and exam planner.
- Assignment management.
- Lab inventory and equipment maintenance.
- Faculty substitution planning.
- Bulk report generation.

Do not silently expand the first implementation phase to include all of these. Prioritize them only after the core requirements are approved.

## 12. Current exclusions and guardrails

- No web application/dashboard.
- No shell-based user interface.
- No face-recognition or biometric attendance.
- No duplicate marks calculator.
- No answer-key generation in the question-paper generator.
- No mandatory examination seating allocation.
- No hall-ticket or result-publication workflow in the examination module.
- No forced Admin approval for teacher resource uploads.
- No difficulty selector for AI question generation.
- No offline AI question-paper generation requirement.
- No invented academic rules, subject assignments or timetable constraints.

## 13. Open questions before implementation approval

1. Exact Mid-1/Mid-2 question-paper pattern, including question counts, marks, choices and duration.
2. Whether different subjects or branches use different internal paper patterns.
3. Exact period timings and breaks from the supplied timetable workbook, including practical-block conventions.
4. Whether workload values in the workbook separate theory and practical periods or combine them.
5. Timetable generation priorities when all workload requirements cannot fit without conflicts.
6. Whether timetable manual edits require HOD/Admin approval before publication.
7. Exact examination seating capacity, student ordering and printable layout.
8. PC desktop framework and supported operating systems.
9. File formats, size limits and storage/retention policy for shared resources.
10. Detailed role permissions beyond confirmed Admin/HOD/Teacher requirements.
11. Exact additional marks-calculator operations and approved formulas.

Ask focused questions and update this document as decisions are made. Do not repeatedly ask questions already answered here.

## 14. Suggested implementation sequence (subject to final approval)

1. Finalize product requirements and open policy questions.
2. Finalize shared domain model for curriculum versions, batches, branches, semesters, subjects, sections, teachers and assignments.
3. Establish Windows/Linux desktop targets using the shared Flutter application and verify feature parity with Android.
4. Establish secure server-side AI configuration and shared-resource storage.
5. Complete cross-client synchronization and permissions.
6. Expand the existing marks/attendance calculator functionality.
7. Implement curriculum/resource library and batch-aware document associations.
8. Implement Gemini question-paper generation after the examination pattern is confirmed.
9. Implement timetable generation using the supplied Excel workbook as reference.
10. Implement examination scheduling and optional teacher-controlled seating.
11. Add approved reporting and utility modules.

Each implementation unit must include tests, documentation updates and GitHub Actions validation. Do not claim a feature is complete until relevant checks pass.

## 15. Source references supplied by the user

1. **Timetable and workload workbook:** FINAL-TIMETABLE -3-12-2026-2.xlsx, with TT-19.11.26 and WORK LOAD sheets. Use it as the reference for generating the college's weekly timetable and workload inputs.
2. **C-23 curriculum:** c23-DCME-1(2).pdf — Diploma in Computer Engineering, Curriculum-2023, SBTET Andhra Pradesh. Its curriculum applicability, subject/syllabus structure and examination rules are relevant references. The actual internal examination pattern still needs user confirmation.

This document records the current discussion. It does not mean every open question has been answered or that implementation of all features has been authorized.
