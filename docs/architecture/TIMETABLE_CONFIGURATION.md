# Timetable Configuration Foundation

**Status:** Database foundation only. CRUD APIs, timetable generation, conflict detection, review and publication are not implemented by this document.

## Requirements covered

The college requirements specify classroom and laboratory records with capacity and equipment, plus working days, period timings and breaks. Timetable generation must use this configuration and must place theory and lab sessions in one combined weekly timetable.

## Persisted configuration

- **Room:** college-owned classroom or laboratory; optional branch association; unique college room code; positive capacity; equipment labels; active/inactive state.
- **ScheduleDay:** one row per college weekday, with an explicit working/non-working flag.
- **PeriodSlot:** ordered college-wide time slot with a label, start/end minute offsets from midnight, and PERIOD or BREAK type.

Time is stored as minute offsets to avoid timezone conversion affecting a recurring wall-clock college timetable. Values are bounded to a single day and end must be later than start.

Day numbers use ISO weekday numbering (1 = Monday through 7 = Sunday). This is a storage convention, not a claim about the college's actual working days; the college must configure those values.

## Integrity and tenant boundaries

- Room codes are unique within a college.
- A room may be shared college-wide (branchId = null) or associated with a branch.
- Room capacity must be positive.
- Schedule days are unique per college/day and limited to 1–7.
- Period sequence is unique per college.
- Period start/end values must be within a day and form a positive interval.
- Foreign keys prevent deleting a college or branch while its configuration depends on it.

API services must additionally verify that an optional room branch belongs to the authenticated college. The database foreign keys alone do not prove that a room's branch and college IDs refer to the same tenant.

## Not yet implemented

1. Admin APIs and web UI to manage rooms, equipment, working days, period slots and breaks.
2. Per-room and per-teacher availability/exceptions, including holidays and special days.
3. Timetable entities and immutable/published versions.
4. Generation inputs for weekly theory counts, practical counts and consecutive lab duration.
5. Constraint-aware allocation and conflict reporting for teacher, section, room and lab.
6. Review, manual adjustment, regeneration, publication, print and download.
7. Tests for real scheduling constraints and representative college data.

Do not generate or publish a timetable until the missing configuration and scheduling behavior is implemented and validated.
