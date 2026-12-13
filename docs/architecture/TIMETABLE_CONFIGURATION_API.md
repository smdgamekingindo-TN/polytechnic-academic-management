# Timetable configuration API

Admin manages rooms/laboratories, working weekdays and ordered period/break slots. Authenticated HODs and teachers can read configuration; room reads are restricted to shared rooms and their authorized branches. All queries are scoped to the authenticated college; clients cannot submit a college ID.

## Endpoints

- `GET /api/v1/rooms[?branchId=]`, `GET /api/v1/rooms/:roomId`
- Admin: `POST/PATCH/DELETE /api/v1/rooms` (PATCH/DELETE use `/rooms/:roomId`)
- `GET /api/v1/schedule-days`; Admin: `POST /api/v1/schedule-days`, `PATCH/DELETE /api/v1/schedule-days/:dayId`
- `GET /api/v1/period-slots`; Admin: `POST /api/v1/period-slots`, `PATCH/DELETE /api/v1/period-slots/:slotId`

Weekdays use ISO numbering (Monday=1, Sunday=7). Period times are minute offsets from midnight; start is inclusive and end is exclusive. Breaks use type `BREAK` and must never be allocated as lessons. The database enforces valid weekday/time ranges and unique room codes/day/slot sequence per college. Duplicate values return 409. Room branch association is checked against the authenticated college.

This API only configures timetable inputs. It does not implement teacher/room/section availability, subject period requirements, timetable generation, conflict resolution, versions, publication or exports. Do not treat configuration as a generated timetable.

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
