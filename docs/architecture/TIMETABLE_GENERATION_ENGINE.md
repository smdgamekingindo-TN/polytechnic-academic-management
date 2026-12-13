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
