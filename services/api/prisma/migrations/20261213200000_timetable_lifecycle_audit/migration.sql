CREATE TABLE "timetable_lifecycle_events" (
  "id" UUID NOT NULL,
  "timetable_version_id" UUID NOT NULL,
  "actor_id" UUID NOT NULL,
  "from_status" "TimetableStatus" NOT NULL,
  "to_status" "TimetableStatus" NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "timetable_lifecycle_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "timetable_lifecycle_events_timetable_version_id_created_at_idx" ON "timetable_lifecycle_events"("timetable_version_id", "created_at");
CREATE INDEX "timetable_lifecycle_events_actor_id_created_at_idx" ON "timetable_lifecycle_events"("actor_id", "created_at");
ALTER TABLE "timetable_lifecycle_events" ADD CONSTRAINT "timetable_lifecycle_events_timetable_version_id_fkey" FOREIGN KEY ("timetable_version_id") REFERENCES "timetable_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "timetable_lifecycle_events" ADD CONSTRAINT "timetable_lifecycle_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
