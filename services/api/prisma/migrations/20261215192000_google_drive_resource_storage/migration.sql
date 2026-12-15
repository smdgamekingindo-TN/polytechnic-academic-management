-- AlterTable
ALTER TABLE "academic_resources" ADD COLUMN "deleted_at" TIMESTAMP(3),
ADD COLUMN "deleted_by_id" UUID,
ADD COLUMN "drive_file_id" VARCHAR(255),
ADD COLUMN "last_error" TEXT,
ADD COLUMN "storage_provider" VARCHAR(24) NOT NULL DEFAULT 'GOOGLE_DRIVE';

-- CreateTable
CREATE TABLE "resource_audit_events" (
    "id" UUID NOT NULL,
    "resource_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "action" VARCHAR(40) NOT NULL,
    "details" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resource_audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "academic_resources_drive_file_id_idx" ON "academic_resources"("drive_file_id");

-- CreateIndex
CREATE INDEX "resource_audit_events_resource_id_created_at_idx" ON "resource_audit_events"("resource_id", "created_at");

-- AddForeignKey
ALTER TABLE "resource_audit_events" ADD CONSTRAINT "resource_audit_events_resource_id_fkey" FOREIGN KEY ("resource_id") REFERENCES "academic_resources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
