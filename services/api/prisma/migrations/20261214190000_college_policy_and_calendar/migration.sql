ALTER TABLE "colleges"
  ADD COLUMN "attendance_threshold_percent" DOUBLE PRECISION NOT NULL DEFAULT 75;

CREATE TYPE "CalendarEventType" AS ENUM ('HOLIDAY', 'EXAM', 'WORKING_DAY', 'DEADLINE', 'EVENT');

CREATE TABLE "academic_calendar_events" (
  "id" UUID NOT NULL,
  "college_id" UUID NOT NULL,
  "academic_year_id" UUID,
  "title" VARCHAR(160) NOT NULL,
  "event_type" "CalendarEventType" NOT NULL DEFAULT 'EVENT',
  "starts_on" DATE NOT NULL,
  "ends_on" DATE NOT NULL,
  "description" VARCHAR(500),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "academic_calendar_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "academic_calendar_events_college_id_starts_on_ends_on_idx"
  ON "academic_calendar_events"("college_id", "starts_on", "ends_on");
CREATE INDEX "academic_calendar_events_academic_year_id_idx"
  ON "academic_calendar_events"("academic_year_id");

ALTER TABLE "academic_calendar_events"
  ADD CONSTRAINT "academic_calendar_events_college_id_fkey"
  FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "academic_calendar_events"
  ADD CONSTRAINT "academic_calendar_events_academic_year_id_fkey"
  FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id") ON DELETE SET NULL ON UPDATE CASCADE;
