CREATE TYPE "AssessmentStatus" AS ENUM ('DRAFT', 'FINALIZED');

CREATE TABLE "assessments" (
  "id" UUID NOT NULL,
  "teaching_assignment_id" UUID NOT NULL,
  "title" VARCHAR(120) NOT NULL,
  "category" VARCHAR(80) NOT NULL,
  "max_marks" DECIMAL(8,2) NOT NULL,
  "assessment_date" DATE,
  "status" "AssessmentStatus" NOT NULL DEFAULT 'DRAFT',
  "created_by_id" UUID NOT NULL,
  "finalized_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "assessments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mark_entries" (
  "id" UUID NOT NULL,
  "assessment_id" UUID NOT NULL,
  "student_id" UUID NOT NULL,
  "marks" DECIMAL(8,2) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "mark_entries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mark_corrections" (
  "id" UUID NOT NULL,
  "mark_entry_id" UUID NOT NULL,
  "actor_id" UUID NOT NULL,
  "previous_marks" DECIMAL(8,2) NOT NULL,
  "new_marks" DECIMAL(8,2) NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mark_corrections_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "assessments_teaching_assignment_id_created_at_idx" ON "assessments"("teaching_assignment_id", "created_at");
CREATE UNIQUE INDEX "mark_entries_assessment_id_student_id_key" ON "mark_entries"("assessment_id", "student_id");
CREATE INDEX "mark_entries_student_id_assessment_id_idx" ON "mark_entries"("student_id", "assessment_id");
CREATE INDEX "mark_corrections_mark_entry_id_created_at_idx" ON "mark_corrections"("mark_entry_id", "created_at");
CREATE INDEX "mark_corrections_actor_id_created_at_idx" ON "mark_corrections"("actor_id", "created_at");

ALTER TABLE "assessments" ADD CONSTRAINT "assessments_teaching_assignment_id_fkey"
  FOREIGN KEY ("teaching_assignment_id") REFERENCES "teaching_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mark_entries" ADD CONSTRAINT "mark_entries_assessment_id_fkey"
  FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mark_entries" ADD CONSTRAINT "mark_entries_student_id_fkey"
  FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mark_corrections" ADD CONSTRAINT "mark_corrections_mark_entry_id_fkey"
  FOREIGN KEY ("mark_entry_id") REFERENCES "mark_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mark_corrections" ADD CONSTRAINT "mark_corrections_actor_id_fkey"
  FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
