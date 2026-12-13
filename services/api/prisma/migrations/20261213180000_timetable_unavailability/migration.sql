CREATE TABLE "timetable_unavailability" (
  "id" UUID NOT NULL,
  "teacher_id" UUID,
  "room_id" UUID,
  "section_id" UUID,
  "day_of_week" INTEGER NOT NULL,
  "starts_at_minute" INTEGER NOT NULL,
  "ends_at_minute" INTEGER NOT NULL,
  "reason" VARCHAR(240),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "timetable_unavailability_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "timetable_unavailability_one_resource_check"
    CHECK (num_nonnulls("teacher_id", "room_id", "section_id") = 1),
  CONSTRAINT "timetable_unavailability_day_check"
    CHECK ("day_of_week" BETWEEN 1 AND 7),
  CONSTRAINT "timetable_unavailability_time_check"
    CHECK ("starts_at_minute" >= 0 AND "ends_at_minute" <= 1440 AND "ends_at_minute" > "starts_at_minute")
);

CREATE INDEX "timetable_unavailability_teacher_id_day_of_week_idx"
  ON "timetable_unavailability"("teacher_id", "day_of_week");
CREATE INDEX "timetable_unavailability_room_id_day_of_week_idx"
  ON "timetable_unavailability"("room_id", "day_of_week");
CREATE INDEX "timetable_unavailability_section_id_day_of_week_idx"
  ON "timetable_unavailability"("section_id", "day_of_week");

ALTER TABLE "timetable_unavailability"
  ADD CONSTRAINT "timetable_unavailability_teacher_id_fkey"
  FOREIGN KEY ("teacher_id") REFERENCES "teachers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "timetable_unavailability"
  ADD CONSTRAINT "timetable_unavailability_room_id_fkey"
  FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "timetable_unavailability"
  ADD CONSTRAINT "timetable_unavailability_section_id_fkey"
  FOREIGN KEY ("section_id") REFERENCES "sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
