CREATE TYPE "ResourceStatus" AS ENUM ('UPLOADING', 'READY', 'ARCHIVED');
CREATE TABLE "academic_resources" (
  "id" UUID NOT NULL,
  "college_id" UUID NOT NULL,
  "uploaded_by_id" UUID NOT NULL,
  "curriculum_id" UUID,
  "branch_id" UUID,
  "curriculum_subject_id" UUID,
  "unit_id" UUID,
  "topic_id" UUID,
  "semester" INTEGER,
  "resource_type" VARCHAR(40) NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "description" TEXT,
  "file_name" VARCHAR(255) NOT NULL,
  "mime_type" VARCHAR(120) NOT NULL,
  "size_bytes" BIGINT NOT NULL,
  "object_path" TEXT NOT NULL,
  "status" "ResourceStatus" NOT NULL DEFAULT 'UPLOADING',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "academic_resources_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "academic_resources_object_path_key" ON "academic_resources"("object_path");
CREATE INDEX "academic_resources_college_id_status_created_at_idx" ON "academic_resources"("college_id","status","created_at");
CREATE INDEX "academic_resources_curriculum_id_branch_id_semester_idx" ON "academic_resources"("curriculum_id","branch_id","semester");
CREATE INDEX "academic_resources_curriculum_subject_id_unit_id_topic_id_idx" ON "academic_resources"("curriculum_subject_id","unit_id","topic_id");
ALTER TABLE "academic_resources" ADD CONSTRAINT "academic_resources_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "academic_resources" ADD CONSTRAINT "academic_resources_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "academic_resources" ADD CONSTRAINT "academic_resources_curriculum_id_fkey" FOREIGN KEY ("curriculum_id") REFERENCES "curriculums"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "academic_resources" ADD CONSTRAINT "academic_resources_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "academic_resources" ADD CONSTRAINT "academic_resources_curriculum_subject_id_fkey" FOREIGN KEY ("curriculum_subject_id") REFERENCES "curriculum_subjects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "academic_resources" ADD CONSTRAINT "academic_resources_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "curriculum_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "academic_resources" ADD CONSTRAINT "academic_resources_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "curriculum_topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;
