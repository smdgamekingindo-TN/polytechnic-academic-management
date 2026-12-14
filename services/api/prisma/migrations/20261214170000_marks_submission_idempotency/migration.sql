CREATE TABLE "mark_submissions" (
    "id" UUID NOT NULL,
    "client_request_id" UUID NOT NULL,
    "assessment_id" UUID NOT NULL,
    "submitted_by_id" UUID NOT NULL,
    "payload_hash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mark_submissions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "mark_submissions_client_request_id_key"
    ON "mark_submissions"("client_request_id");
CREATE INDEX "mark_submissions_assessment_id_created_at_idx"
    ON "mark_submissions"("assessment_id", "created_at");
CREATE INDEX "mark_submissions_submitted_by_id_created_at_idx"
    ON "mark_submissions"("submitted_by_id", "created_at");

ALTER TABLE "mark_submissions"
    ADD CONSTRAINT "mark_submissions_assessment_id_fkey"
    FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mark_submissions"
    ADD CONSTRAINT "mark_submissions_submitted_by_id_fkey"
    FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
