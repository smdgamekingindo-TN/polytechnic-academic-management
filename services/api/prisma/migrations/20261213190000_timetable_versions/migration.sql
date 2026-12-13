CREATE TYPE "TimetableStatus" AS ENUM ('DRAFT', 'GENERATED', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "TimetableSessionType" AS ENUM ('THEORY', 'PRACTICAL');

CREATE TABLE "timetable_versions" (
  "id" UUID NOT NULL,
  "section_id" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "status" "TimetableStatus" NOT NULL DEFAULT 'DRAFT',
  "name" VARCHAR(120),
  "created_by_id" UUID,
  "published_by_id" UUID,
  "generated_at" TIMESTAMP(3),
  "published_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "timetable_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "timetable_versions_version_check" CHECK ("version" > 0)
);

CREATE TABLE "timetable_entries" (
  "id" UUID NOT NULL,
  "timetable_version_id" UUID NOT NULL,
  "day_of_week" INTEGER NOT NULL,
  "period_slot_id" UUID NOT NULL,
  "teaching_assignment_id" UUID NOT NULL,
  "room_id" UUID NOT NULL,
  "session_type" "TimetableSessionType" NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "timetable_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "timetable_entries_day_check" CHECK ("day_of_week" BETWEEN 1 AND 7)
);

CREATE UNIQUE INDEX "timetable_versions_section_id_version_key" ON "timetable_versions"("section_id", "version");
CREATE INDEX "timetable_versions_section_id_status_idx" ON "timetable_versions"("section_id", "status");
CREATE UNIQUE INDEX "timetable_entries_version_day_slot_key" ON "timetable_entries"("timetable_version_id", "day_of_week", "period_slot_id");
CREATE INDEX "timetable_entries_assignment_day_idx" ON "timetable_entries"("teaching_assignment_id", "day_of_week");
CREATE INDEX "timetable_entries_room_day_idx" ON "timetable_entries"("room_id", "day_of_week");

ALTER TABLE "timetable_versions" ADD CONSTRAINT "timetable_versions_section_id_fkey"
  FOREIGN KEY ("section_id") REFERENCES "sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "timetable_versions" ADD CONSTRAINT "timetable_versions_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "timetable_versions" ADD CONSTRAINT "timetable_versions_published_by_id_fkey"
  FOREIGN KEY ("published_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "timetable_entries" ADD CONSTRAINT "timetable_entries_version_id_fkey"
  FOREIGN KEY ("timetable_version_id") REFERENCES "timetable_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "timetable_entries" ADD CONSTRAINT "timetable_entries_period_slot_id_fkey"
  FOREIGN KEY ("period_slot_id") REFERENCES "period_slots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "timetable_entries" ADD CONSTRAINT "timetable_entries_teaching_assignment_id_fkey"
  FOREIGN KEY ("teaching_assignment_id") REFERENCES "teaching_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "timetable_entries" ADD CONSTRAINT "timetable_entries_room_id_fkey"
  FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
