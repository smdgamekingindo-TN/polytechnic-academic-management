# Timetable generation engine

The scheduling engine is a deterministic, side-effect-free TypeScript module. It accepts a normalized section schedule, working weekdays, configured lesson slots, eligible rooms, enrollment count, teaching assignments and weekly requirements, recurring unavailability, and already occupied published schedule intervals.

## Allocation rules

- Theory requirements become single-period sessions.
- Practical requirements are split into blocks of exactly the configured consecutive session length. A practical total that cannot form complete blocks is rejected.
- Only configured `PERIOD` slots can be selected. A practical block requires adjacent sequence numbers and exact end/start time continuity; breaks and gaps cannot be bridged.
- Theory uses classrooms; practical uses laboratories.
- Room capacity, optional required laboratory, and any explicitly supplied required equipment are enforced.
- Section, teacher and room overlaps are prohibited. Existing entries occupy teacher and room intervals.
- Recurring section, teacher and room unavailability is enforced using half-open time intervals.
- The search is deterministic: sessions with the fewest candidate placements are attempted first, followed by longer sessions and stable assignment/type ordering. Candidate weekdays, slots and rooms are stable-sorted.
- A configurable search-node limit bounds work and returns `SEARCH_LIMIT` rather than hanging.

The engine returns a complete allocation or a structured failure. It never returns a partial schedule as successful.

## Current boundary

This PR establishes and tests the pure allocation engine only. It does not load database records, persist entries, create or mutate timetable versions, or expose a generation endpoint. The API integration must normalize college/branch scoped data, include published teacher/room conflicts, run validation after generation, and replace draft entries atomically before generation can be used by the application.

The current database schema stores room equipment but does not define required equipment on subjects or teaching assignments. The pure engine can enforce equipment only when a caller supplies a requirement list; no college equipment policy is invented here.


## Persisted draft generation API

The database integration exposes `POST /api/v1/timetables/:timetableId/generate` for Admin and HOD users.

- The timetable must be an accessible `DRAFT`; published and archived versions are never modified.
- The service loads the section's teaching assignments and weekly requirements, working days, period slots, active branch/college rooms, enrollment count, and recurring section/teacher/room unavailability.
- Missing weekly requirements or core schedule configuration stop generation before any draft entries are changed.
- Published timetable entries in the same college are supplied as existing teacher/room occupancy constraints.
- The pure engine must return a complete schedule. Its structured failure is returned as a conflict and the current draft remains untouched.
- Successful output replaces draft entries inside a serializable database transaction. The persisted timetable is then checked with the timetable validation service before the transaction commits. Validation failure rolls the transaction back, preserving the previous draft entries.
- Successful generation records `generatedAt` while retaining the `DRAFT` status. Lifecycle promotion to `GENERATED` and publication are intentionally handled by the later lifecycle work.
- Required laboratory selection is enforced from the existing requirement field. Equipment constraints remain unavailable until the domain schema defines an assignment-level required-equipment policy.


## Timetable lifecycle and publication

The lifecycle API is `POST /api/v1/timetables/:timetableId/transitions` with one action: `GENERATE`, `PUBLISH`, or `ARCHIVE`. Only Admin and HOD users can transition versions, and every operation is scoped to the caller's college and (for HOD) assigned branches.

- `DRAFT → GENERATED` is allowed only after the database-backed generator has populated `generatedAt`. The timetable is validated before the transition.
- `GENERATED → PUBLISHED` re-runs validation in the same serializable transaction. Any previous published version for that section is archived atomically, then the selected version is published and its publisher/time recorded.
- `PUBLISHED → ARCHIVED` archives the published version.
- All other transitions are rejected. Published and archived entries are immutable. Admin/HOD may make manual adjustments while a version is DRAFT or GENERATED; publication validation is the final gate.
- Each successful transition writes an immutable lifecycle event containing actor, prior status, new status and timestamp in the same transaction.

The transition does not invent college approval roles, effective dates or other policy. Publication is the explicit Admin/HOD action.
