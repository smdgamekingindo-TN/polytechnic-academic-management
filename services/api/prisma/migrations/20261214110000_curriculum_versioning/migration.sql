CREATE TABLE "curriculums" (
  "id" UUID NOT NULL,
  "college_id" UUID NOT NULL,
  "code" VARCHAR(40) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "description" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "curriculums_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "curriculum_batches" (
  "id" UUID NOT NULL,
  "curriculum_id" UUID NOT NULL,
  "college_id" UUID NOT NULL,
  "admission_year" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "curriculum_batches_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "curriculum_branches" (
  "id" UUID NOT NULL,
  "curriculum_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "curriculum_branches_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "curriculums_college_id_code_key" ON "curriculums"("college_id","code");
CREATE INDEX "curriculums_college_id_is_active_idx" ON "curriculums"("college_id","is_active");
CREATE UNIQUE INDEX "curriculum_batches_college_id_admission_year_key" ON "curriculum_batches"("college_id","admission_year");
CREATE INDEX "curriculum_batches_admission_year_idx" ON "curriculum_batches"("admission_year");
CREATE UNIQUE INDEX "curriculum_branches_curriculum_id_branch_id_key" ON "curriculum_branches"("curriculum_id","branch_id");
CREATE INDEX "curriculum_branches_branch_id_idx" ON "curriculum_branches"("branch_id");
ALTER TABLE "curriculums" ADD CONSTRAINT "curriculums_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "curriculum_batches" ADD CONSTRAINT "curriculum_batches_curriculum_id_fkey" FOREIGN KEY ("curriculum_id") REFERENCES "curriculums"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "curriculum_batches" ADD CONSTRAINT "curriculum_batches_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "curriculum_branches" ADD CONSTRAINT "curriculum_branches_curriculum_id_fkey" FOREIGN KEY ("curriculum_id") REFERENCES "curriculums"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "curriculum_branches" ADD CONSTRAINT "curriculum_branches_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
