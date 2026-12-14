CREATE TABLE "college_ai_configurations" (
  "id" UUID NOT NULL,
  "college_id" UUID NOT NULL,
  "provider" VARCHAR(24) NOT NULL DEFAULT 'GEMINI',
  "model" VARCHAR(80) NOT NULL DEFAULT 'gemini-2.5-flash',
  "encrypted_api_key" TEXT NOT NULL,
  "encryption_iv" TEXT NOT NULL,
  "encryption_tag" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "college_ai_configurations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "college_ai_configurations_college_id_key" ON "college_ai_configurations"("college_id");
ALTER TABLE "college_ai_configurations"
  ADD CONSTRAINT "college_ai_configurations_college_id_fkey"
  FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
