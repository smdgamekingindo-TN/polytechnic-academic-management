CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT');

CREATE TABLE "attendance_sessions" (
  "id" UUID NOT NULL,
  "teaching_assignment_id" UUID NOT NULL,
  "attendance_date" DATE NOT NULL,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "attendance_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "attendance_records" (
  "id" UUID NOT NULL,
  "attendance_session_id" UUID NOT NULL,
  "student_id" UUID NOT NULL,
  "status" "AttendanceStatus" NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "attendance_corrections" (
  "id" UUID NOT NULL,
  "attendance_record_id" UUID NOT NULL,
  "actor_id" UUID NOT NULL,
  "previous_status" "AttendanceStatus" NOT NULL,
  "new_status" "AttendanceStatus" NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "attendance_corrections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "attendance_records_attendance_session_id_student_id_key" ON "attendance_records"("attendance_session_id", "student_id");
CREATE INDEX "attendance_sessions_teaching_assignment_id_attendance_date_idx" ON "attendance_sessions"("teaching_assignment_id", "attendance_date");
CREATE INDEX "attendance_records_student_id_attendance_session_id_idx" ON "attendance_records"("student_id", "attendance_session_id");
CREATE INDEX "attendance_corrections_attendance_record_id_created_at_idx" ON "attendance_corrections"("attendance_record_id", "created_at");
CREATE INDEX "attendance_corrections_actor_id_created_at_idx" ON "attendance_corrections"("actor_id", "created_at");

ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_teaching_assignment_id_fkey" FOREIGN KEY ("teaching_assignment_id") REFERENCES "teaching_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_attendance_session_id_fkey" FOREIGN KEY ("attendance_session_id") REFERENCES "attendance_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_corrections" ADD CONSTRAINT "attendance_corrections_attendance_record_id_fkey" FOREIGN KEY ("attendance_record_id") REFERENCES "attendance_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_corrections" ADD CONSTRAINT "attendance_corrections_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
