CREATE TABLE "curriculum_subjects" (
  "id" UUID NOT NULL,
  "curriculum_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "semester" INTEGER NOT NULL,
  "code" VARCHAR(40) NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "type" "SubjectType" NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "curriculum_subjects_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "curriculum_units" (
  "id" UUID NOT NULL,
  "curriculum_subject_id" UUID NOT NULL,
  "number" INTEGER NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "description" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "curriculum_units_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "curriculum_topics" (
  "id" UUID NOT NULL,
  "unit_id" UUID NOT NULL,
  "number" INTEGER NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "description" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "curriculum_topics_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "curriculum_subjects_curriculum_id_branch_id_semester_code_key" ON "curriculum_subjects"("curriculum_id","branch_id","semester","code");
CREATE INDEX "curriculum_subjects_curriculum_id_branch_id_semester_idx" ON "curriculum_subjects"("curriculum_id","branch_id","semester");
CREATE UNIQUE INDEX "curriculum_units_curriculum_subject_id_number_key" ON "curriculum_units"("curriculum_subject_id","number");
CREATE INDEX "curriculum_units_curriculum_subject_id_idx" ON "curriculum_units"("curriculum_subject_id");
CREATE UNIQUE INDEX "curriculum_topics_unit_id_number_key" ON "curriculum_topics"("unit_id","number");
CREATE INDEX "curriculum_topics_unit_id_idx" ON "curriculum_topics"("unit_id");
ALTER TABLE "curriculum_subjects" ADD CONSTRAINT "curriculum_subjects_curriculum_id_fkey" FOREIGN KEY ("curriculum_id") REFERENCES "curriculums"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "curriculum_subjects" ADD CONSTRAINT "curriculum_subjects_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "curriculum_units" ADD CONSTRAINT "curriculum_units_curriculum_subject_id_fkey" FOREIGN KEY ("curriculum_subject_id") REFERENCES "curriculum_subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "curriculum_topics" ADD CONSTRAINT "curriculum_topics_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "curriculum_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;
