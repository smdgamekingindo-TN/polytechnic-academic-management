CREATE TABLE "practical_batches" (
  "id" UUID NOT NULL,
  "college_id" UUID NOT NULL,
  "section_id" UUID NOT NULL,
  "subject_id" UUID NOT NULL,
  "teacher_id" UUID NOT NULL,
  "room_id" UUID NOT NULL,
  "name" VARCHAR(80) NOT NULL,
  "student_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "day_of_week" INTEGER,
  "starts_at_minute" INTEGER,
  "ends_at_minute" INTEGER,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "practical_batches_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "practical_batches_college_id_section_id_idx" ON "practical_batches"("college_id", "section_id");
CREATE INDEX "practical_batches_room_id_day_of_week_idx" ON "practical_batches"("room_id", "day_of_week");

CREATE TABLE "exam_sessions" (
  "id" UUID NOT NULL,
  "college_id" UUID NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "exam_date" DATE NOT NULL,
  "starts_at_minute" INTEGER NOT NULL,
  "ends_at_minute" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "exam_sessions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "exam_sessions_college_id_exam_date_idx" ON "exam_sessions"("college_id", "exam_date");

CREATE TABLE "exam_room_allocations" (
  "id" UUID NOT NULL,
  "exam_session_id" UUID NOT NULL,
  "room_id" UUID NOT NULL,
  "invigilator_teacher_id" UUID,
  "student_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "exam_room_allocations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "exam_room_allocations_exam_session_id_room_id_key" ON "exam_room_allocations"("exam_session_id", "room_id");
CREATE INDEX "exam_room_allocations_exam_session_id_idx" ON "exam_room_allocations"("exam_session_id");
ALTER TABLE "exam_room_allocations" ADD CONSTRAINT "exam_room_allocations_exam_session_id_fkey"
  FOREIGN KEY ("exam_session_id") REFERENCES "exam_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
