# Offline Academic Toolkit — Product Scope

**Decision:** Face-recognition attendance is out of scope. PAMS will use teacher-controlled manual attendance and practical academic tools. No camera-based identity recognition or biometric enrollment is planned.

## Product principle

A teacher must be able to use the core academic tools without an active internet connection. On Android, the app uses a local SQLite database and local calculation/generation logic. Internet is optional for synchronization, sharing and centrally managed updates; it is not a runtime dependency for a saved offline workspace.

The first offline workspace must be initialized with data through either a previous successful sync or an authorized local import. Never pretend that a device has the latest college records when it has not synchronized.

## Core offline modules

### 1. Marks calculator
- Calculate totals, percentages, weighted scores, averages and remaining marks using user-configured components.
- Support subject-wise and exam-wise calculation sheets.
- Allow a college-approved formula to be configured and saved as a named profile.
- Show each component and calculation step.
- Flag missing, out-of-range and maximum-mark violations.
- Do not assume pass marks, grade bands, internal/external weighting or rounding rules. Those require an approved college profile.
- Keep calculator-only data separate from official marks records until a teacher explicitly saves/submits it.

### 2. Attendance calculator
- Calculate attendance percentage from attended and conducted classes.
- Show shortage against a configurable threshold.
- Calculate how many consecutive attended classes are needed to reach a target percentage.
- Calculate how many classes can be missed while staying above the target.
- Support subject-wise and overall summaries.
- Explain the numerator and denominator; exclude cancelled classes only when the college policy says they are excluded.
- Work with locally cached attendance data and allow a standalone manual calculator.

### 3. Question-paper generator
- Work offline from a locally stored question bank, syllabus units/topics, CO mapping and paper templates.
- Filter by subject, unit, question type, marks, difficulty and CO.
- Build a paper against a configurable blueprint and total marks.
- Validate total marks, section counts, duplicate questions and required CO/unit coverage.
- Offer deterministic shuffle/alternate paper sets with a saved seed so a paper can be reproduced.
- Export/print a paper and answer key separately.
- Never invent a question or claim CO coverage when source question-bank metadata is missing.
- Generated papers remain drafts until a teacher reviews and approves them.

### 4. Timetable generator
- Generate a weekly timetable from locally available teachers, sections, subjects, rooms/labs, period slots, weekly requirements, availability and practical block lengths.
- Detect teacher, section, room and lab clashes.
- Respect room capacity, equipment, working days, breaks and consecutive practical sessions.
- Show unscheduled requirements and the reason no valid slot was found.
- Allow manual adjustment, validation and local save.
- Keep version history and mark a timetable as published only through an authorized workflow.
- The generator must not claim an optimal timetable when it only found a valid one.

### 5. Lab and practical allocator
- Allocate practical subjects/batches to available labs and time slots.
- Support configurable batch size, lab capacity, equipment requirements, instructor availability and session length.
- Allocate students into practical batches using the selected roster and a reproducible allocation order.
- Detect over-capacity, missing equipment and instructor/lab conflicts.
- Allow manual reassignment with validation.
- Export batch lists and lab schedules for offline printing.

## Common college tools to prioritize next

1. **Exam seating and room allocator:** seat students by exam, room capacity and configured spacing; export room-wise and student-wise seat lists.
2. **Practical batch allocator:** batch creation, batch rosters, lab rotations and attendance lists.
3. **Result analysis:** subject/exam totals, pass/fail only when approved rules are configured, highest/lowest/average and CO attainment where source data supports it.
4. **Faculty workload calculator:** periods per week, theory/practical split, substitutions and workload summaries.
5. **Syllabus completion tracker:** planned versus completed units and remaining periods.
6. **Academic calendar and exam planner:** dates, holidays, internal exams, practicals and deadlines.
7. **Student promotion and backlog tracker:** eligibility only from college-approved rules; preview before bulk promotion.
8. **Room/lab inventory and maintenance:** equipment list, issue log and maintenance status.

These are proposed priorities, not assumptions about college policy. Each module must have explicit input, validation, calculation rules and export behavior before implementation.

## Offline data and synchronization

- Persist user-created drafts locally before showing a successful save.
- Keep local data scoped to the signed-in user and college.
- Include data provenance and last-synchronized time for cached rosters, timetable, question bank and rules.
- Keep offline calculations available even when the cache is stale, but visibly warn that underlying college data may be outdated.
- Use stable operation IDs/idempotency keys for official attendance/marks changes.
- Never silently overwrite server records. Surface conflicts for review.
- Export/backup user-created question banks, templates, generated papers and schedules to local files.
- No internet calls, cloud AI or remote service may be required during calculation or generation.
- Optional synchronization must resume safely when connectivity returns.

## Delivery order

1. Complete marks and attendance calculator tools using configurable rules.
2. Finish mobile marks entry and durable offline submission.
3. Build the offline question bank and blueprint-based paper generator.
4. Build timetable generation using the existing timetable configuration and validation foundations.
5. Build practical/lab batch and room allocation.
6. Add exam seating, result analysis, workload and syllabus tracking.
7. Add optional synchronization/export and cross-device workflows.

## Acceptance criteria

- Each calculator produces the same result in airplane mode as it does online for identical inputs.
- Each generator can run from locally available data without making a network request.
- Invalid or incomplete inputs produce clear validation messages; no missing policy is silently guessed.
- Generated outputs can be saved, reopened, edited and exported offline.
- Timetable and allocation outputs include conflict/unscheduled explanations.
- Official records remain distinct from scratch calculations and unapproved generated drafts.
