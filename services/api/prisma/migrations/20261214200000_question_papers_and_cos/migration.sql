CREATE TYPE "QuestionType" AS ENUM ('MCQ', 'SHORT', 'LONG');
CREATE TYPE "QuestionPaperStatus" AS ENUM ('DRAFT', 'SUBMITTED_FOR_REVIEW', 'APPROVED', 'REJECTED');

CREATE TABLE "course_outcomes" (
  "id" UUID NOT NULL,
  "curriculum_subject_id" UUID NOT NULL,
  "code" VARCHAR(20) NOT NULL,
  "description" VARCHAR(500) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "course_outcomes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "course_outcomes_curriculum_subject_id_code_key" ON "course_outcomes"("curriculum_subject_id", "code");
CREATE INDEX "course_outcomes_curriculum_subject_id_idx" ON "course_outcomes"("curriculum_subject_id");
ALTER TABLE "course_outcomes" ADD CONSTRAINT "course_outcomes_curriculum_subject_id_fkey"
  FOREIGN KEY ("curriculum_subject_id") REFERENCES "curriculum_subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "question_bank_items" (
  "id" UUID NOT NULL,
  "college_id" UUID NOT NULL,
  "curriculum_subject_id" UUID NOT NULL,
  "unit_id" UUID,
  "topic_id" UUID,
  "course_outcome_id" UUID,
  "question_type" "QuestionType" NOT NULL,
  "prompt" TEXT NOT NULL,
  "options" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "marks" INTEGER NOT NULL,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "question_bank_items_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "question_bank_items_college_id_curriculum_subject_id_idx" ON "question_bank_items"("college_id", "curriculum_subject_id");
CREATE INDEX "question_bank_items_unit_id_topic_id_idx" ON "question_bank_items"("unit_id", "topic_id");
ALTER TABLE "question_bank_items" ADD CONSTRAINT "question_bank_items_curriculum_subject_id_fkey"
  FOREIGN KEY ("curriculum_subject_id") REFERENCES "curriculum_subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "question_bank_items" ADD CONSTRAINT "question_bank_items_course_outcome_id_fkey"
  FOREIGN KEY ("course_outcome_id") REFERENCES "course_outcomes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "question_bank_items" ADD CONSTRAINT "question_bank_items_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "paper_patterns" (
  "id" UUID NOT NULL,
  "college_id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "total_marks" INTEGER NOT NULL,
  "duration_minutes" INTEGER NOT NULL,
  "instructions" VARCHAR(1000),
  "sections_json" JSONB NOT NULL,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "paper_patterns_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "paper_patterns_college_id_idx" ON "paper_patterns"("college_id");
ALTER TABLE "paper_patterns" ADD CONSTRAINT "paper_patterns_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "question_papers" (
  "id" UUID NOT NULL,
  "college_id" UUID NOT NULL,
  "curriculum_subject_id" UUID NOT NULL,
  "pattern_id" UUID,
  "title" VARCHAR(160) NOT NULL,
  "status" "QuestionPaperStatus" NOT NULL DEFAULT 'DRAFT',
  "requires_hod_approval" BOOLEAN NOT NULL DEFAULT false,
  "created_by_id" UUID NOT NULL,
  "approved_by_id" UUID,
  "approved_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "question_papers_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "question_papers_college_id_curriculum_subject_id_idx" ON "question_papers"("college_id", "curriculum_subject_id");
ALTER TABLE "question_papers" ADD CONSTRAINT "question_papers_curriculum_subject_id_fkey"
  FOREIGN KEY ("curriculum_subject_id") REFERENCES "curriculum_subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "question_papers" ADD CONSTRAINT "question_papers_pattern_id_fkey"
  FOREIGN KEY ("pattern_id") REFERENCES "paper_patterns"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "question_papers" ADD CONSTRAINT "question_papers_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "question_papers" ADD CONSTRAINT "question_papers_approved_by_id_fkey"
  FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "question_paper_versions" (
  "id" UUID NOT NULL,
  "question_paper_id" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "items_json" JSONB NOT NULL,
  "source_coverage_note" VARCHAR(500),
  "generated_with_ai" BOOLEAN NOT NULL DEFAULT false,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "question_paper_versions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "question_paper_versions_question_paper_id_version_key" ON "question_paper_versions"("question_paper_id", "version");
ALTER TABLE "question_paper_versions" ADD CONSTRAINT "question_paper_versions_question_paper_id_fkey"
  FOREIGN KEY ("question_paper_id") REFERENCES "question_papers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "question_paper_versions" ADD CONSTRAINT "question_paper_versions_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
