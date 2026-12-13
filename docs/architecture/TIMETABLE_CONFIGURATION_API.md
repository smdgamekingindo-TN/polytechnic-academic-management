# Timetable configuration API

Admin manages rooms/laboratories, working weekdays and ordered period/break slots. Authenticated HODs and teachers can read configuration; room reads are restricted to shared rooms and their authorized branches. All queries are scoped to the authenticated college; clients cannot submit a college ID.

## Endpoints

- `GET /api/v1/rooms[?branchId=]`, `GET /api/v1/rooms/:roomId`
- Admin: `POST/PATCH/DELETE /api/v1/rooms` (PATCH/DELETE use `/rooms/:roomId`)
- `GET /api/v1/schedule-days`; Admin: `POST /api/v1/schedule-days`, `PATCH/DELETE /api/v1/schedule-days/:dayId`
- `GET /api/v1/period-slots`; Admin: `POST /api/v1/period-slots`, `PATCH/DELETE /api/v1/period-slots/:slotId`

Weekdays use ISO numbering (Monday=1, Sunday=7). Period times are minute offsets from midnight; start is inclusive and end is exclusive. Breaks use type `BREAK` and must never be allocated as lessons. The database enforces valid weekday/time ranges and unique room codes/day/slot sequence per college. Duplicate values return 409. Room branch association is checked against the authenticated college.

This API configures timetable inputs. It does not generate timetables, resolve conflicts, manage versions, publish schedules or export them. Do not treat configuration as a generated timetable.

## Weekly subject requirements

Each teaching assignment can have one weekly requirement record. The requirement stores theory periods per week, practical periods per week, the number of consecutive periods in a practical session, and an optional preferred laboratory.

- `GET /api/v1/teaching-assignments/:assignmentId/timetable-requirement`
- `PUT /api/v1/teaching-assignments/:assignmentId/timetable-requirement`
- Admin/HOD: `DELETE /api/v1/teaching-assignments/:assignmentId/timetable-requirement`

Example request:

```json
{
  "theoryPeriodsPerWeek": 4,
  "practicalPeriodsPerWeek": 3,
  "practicalSessionLength": 3,
  "requiredLabId": null
}
```

The assignment must belong to the authenticated college. HOD access is limited to assigned branches; teachers can read and maintain requirements only for their own teaching assignments. A selected laboratory must be active, belong to the same college, be a laboratory, and be either shared or assigned to the section branch. Period counts cannot be negative. No college-specific weekly counts are assumed by the API.

This records inputs for timetable generation only. It does not allocate periods, detect timetable conflicts, or publish schedules.


## Recurring resource unavailability

Admin and HOD users can record recurring weekly unavailability windows for a teacher, room or section. Each record identifies exactly one resource, an ISO weekday (Monday=1 through Sunday=7), and a start/end minute offset from midnight. Start is inclusive and end is exclusive. The range must be within one day and end after start.

- `GET /api/v1/timetable/unavailability?resourceType=TEACHER|ROOM|SECTION&resourceId=<uuid>`
- Admin/HOD: `POST /api/v1/timetable/unavailability`
- Admin/HOD: `DELETE /api/v1/timetable/unavailability/:id`

The API scopes resources to the authenticated college; HODs are restricted to authorized branches. Teachers can read only their own teacher unavailability. These records describe recurring weekday restrictions, not dated leave or one-off exceptions. They are inputs only; they do not yet block timetable allocations because generation and conflict detection are not implemented.


## Versioned weekly timetable data model

A section's complete weekly timetable is represented by a `TimetableVersion`. Each version belongs to exactly one section and has a monotonically assigned version number unique within that section. The status vocabulary is `DRAFT`, `GENERATED`, `PUBLISHED` and `ARCHIVED`. Creation and publication actors and timestamps are retained when present.

A version contains `TimetableEntry` rows. Each entry identifies an ISO weekday, one configured period slot, the teaching assignment, the room and whether the session is theory or practical. The unique constraint on version + weekday + period slot prevents two entries occupying the same section slot in one version. Entries are stored together for theory and practical sessions; there is no separate lab timetable.

This change adds the PostgreSQL schema and migration only. It does not yet expose timetable-version APIs, enforce lifecycle transitions or immutability, validate cross-resource conflicts, generate allocations, or publish a timetable. Those behaviors must be implemented in the scheduling workflow before these records are treated as an authoritative published schedule.


## Draft timetable version API

A section has a sequence of complete weekly timetable versions. Admins and HODs can create a new empty draft; version numbers are assigned by the server in a serializable transaction. Clients cannot provide a section's college, version number, status, creator, or publication metadata.

- `GET /api/v1/sections/:sectionId/timetables` — list versions, newest first.
- Admin/HOD: `POST /api/v1/sections/:sectionId/timetables` — create an empty draft; optional body `{"name":"Semester 1 draft"}`.
- `GET /api/v1/timetables/:timetableId` — retrieve version metadata and entries.
- Admin/HOD: `PATCH /api/v1/timetables/:timetableId` — rename a draft with `{"name":"Updated name"}` or clear its name with `{"name":null}`.
- Admin/HOD: `DELETE /api/v1/timetables/:timetableId` — delete a draft only.

All reads and writes are scoped to the authenticated college. HOD access is restricted to authorized branches. Teachers can read timetables only for sections where they have a teaching assignment. Drafts are the only editable/deletable state. These endpoints do not transition a timetable to GENERATED, PUBLISHED or ARCHIVED; generation, cross-resource conflict validation and publication gates must be implemented before a schedule can be published.


## Draft timetable entry API and validation

Admin/HOD users can add, update or remove entries in a DRAFT version:

- `POST /api/v1/timetables/:timetableId/entries`
- `PATCH /api/v1/timetables/:timetableId/entries/:entryId`
- `DELETE /api/v1/timetables/:timetableId/entries/:entryId`

An entry supplies an ISO weekday, configured period-slot ID, teaching-assignment ID, room ID and `THEORY` or `PRACTICAL` session type. The server derives the section from the timetable version; clients cannot choose a different section or college.

Before saving, the API verifies that the timetable is still a draft; the assignment belongs to that section; the period slot is a lesson period (not a break) in the same college; the weekday is configured as working; the room is active, shared or assigned to the section branch, has sufficient capacity for the section's enrollment count, and matches the session type (classroom for theory, laboratory for practical). A configured preferred lab is enforced for practical entries.

The API checks recurring section, teacher and room unavailability windows using interval overlap, plus section-slot, teacher and room overlaps within the draft and teacher/room overlaps against published timetable versions. Saves run in a serializable transaction. Conflicts return HTTP 409 with a specific error code. Only DRAFT versions can be edited; generated, published and archived versions remain read-only.

This is manual draft entry validation. It does not yet generate a timetable, validate weekly period totals/consecutive practical blocks, or provide a publication transition. Those remain separate scheduling workflow requirements.


## Weekly timetable validation

Authenticated users can inspect a timetable's weekly requirement validation:

- `GET /api/v1/timetables/:timetableId/validation`

The endpoint is read-only and uses the same college, branch and teacher visibility rules as timetable detail. It checks every teaching assignment in the section against its configured weekly requirement and reports:

- Missing weekly requirement records.
- Theory and practical scheduled-period totals that differ from configured weekly totals.
- Practical weekly totals that cannot be divided into the configured session length.
- Practical blocks that are not exactly the configured number of consecutive periods. Consecutive means adjacent configured period sequence numbers with matching end/start minute boundaries on the same weekday.

The response contains `valid`, `issueCount` and structured `issues` with assignment and subject identifiers, expected/actual values where relevant, and day/period sequence details for practical block issues. A timetable is valid only when no issues are reported.

This endpoint does not change timetable state, generate allocations, or publish a timetable. It is a validation report only; publication lifecycle and generation remain separate work.


## Complete weekly timetable read model

`GET /api/v1/timetables/:timetableId` returns a complete weekly display payload for the authorized section. In addition to version metadata and entries, it includes the section, branch and semester context plus `weeklySchedule`:

- `workingDays`: configured working weekdays in ISO order.
- `periodSlots`: all configured period slots in sequence order, including `BREAK` slots so clients can render breaks in their correct positions.
- `entries`: theory and practical sessions together, ordered by weekday and period sequence, with subject, teacher, room and slot details.

The response is read-only and respects the existing college, HOD branch and teacher section visibility scope. Clients can build one weekly grid without guessing working days, period labels or break positions. A missing timetable remains a 404; the API does not synthesize missing college configuration.
