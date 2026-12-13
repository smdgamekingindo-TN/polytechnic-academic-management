CREATE TABLE "timetable_requirements" (
  "id" UUID NOT NULL,
  "teaching_assignment_id" UUID NOT NULL,
  "theory_periods_per_week" INTEGER NOT NULL DEFAULT 0,
  "practical_periods_per_week" INTEGER NOT NULL DEFAULT 0,
  "practical_session_length" INTEGER NOT NULL DEFAULT 1,
  "required_lab_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "timetable_requirements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "timetable_requirements_theory_nonnegative_check" CHECK ("theory_periods_per_week" >= 0),
  CONSTRAINT "timetable_requirements_practical_nonnegative_check" CHECK ("practical_periods_per_week" >= 0),
  CONSTRAINT "timetable_requirements_session_length_positive_check" CHECK ("practical_session_length" > 0)
);

CREATE UNIQUE INDEX "timetable_requirements_teaching_assignment_id_key"
  ON "timetable_requirements"("teaching_assignment_id");
CREATE INDEX "timetable_requirements_required_lab_id_idx"
  ON "timetable_requirements"("required_lab_id");

ALTER TABLE "timetable_requirements" ADD CONSTRAINT "timetable_requirements_teaching_assignment_id_fkey"
  FOREIGN KEY ("teaching_assignment_id") REFERENCES "teaching_assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "timetable_requirements" ADD CONSTRAINT "timetable_requirements_required_lab_id_fkey"
  FOREIGN KEY ("required_lab_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
