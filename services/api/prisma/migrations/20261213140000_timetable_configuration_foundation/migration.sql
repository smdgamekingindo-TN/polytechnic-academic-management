-- Facilities and reusable weekly schedule configuration for timetable planning.

CREATE TYPE "RoomType" AS ENUM ('CLASSROOM', 'LABORATORY');
CREATE TYPE "PeriodSlotType" AS ENUM ('PERIOD', 'BREAK');

CREATE TABLE "rooms" (
  "id" UUID NOT NULL,
  "college_id" UUID NOT NULL,
  "branch_id" UUID,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "type" "RoomType" NOT NULL,
  "capacity" INTEGER NOT NULL,
  "equipment" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "rooms_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "rooms_capacity_positive_check" CHECK ("capacity" > 0)
);

CREATE TABLE "schedule_days" (
  "id" UUID NOT NULL,
  "college_id" UUID NOT NULL,
  "day_of_week" INTEGER NOT NULL,
  "is_working" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "schedule_days_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "schedule_days_day_of_week_check" CHECK ("day_of_week" BETWEEN 1 AND 7)
);

CREATE TABLE "period_slots" (
  "id" UUID NOT NULL,
  "college_id" UUID NOT NULL,
  "sequence" INTEGER NOT NULL,
  "label" TEXT NOT NULL,
  "starts_at_minute" INTEGER NOT NULL,
  "ends_at_minute" INTEGER NOT NULL,
  "type" "PeriodSlotType" NOT NULL DEFAULT 'PERIOD',
  CONSTRAINT "period_slots_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "period_slots_sequence_positive_check" CHECK ("sequence" > 0),
  CONSTRAINT "period_slots_start_minute_check" CHECK ("starts_at_minute" BETWEEN 0 AND 1439),
  CONSTRAINT "period_slots_end_minute_check" CHECK ("ends_at_minute" BETWEEN 1 AND 1440),
  CONSTRAINT "period_slots_time_range_check" CHECK ("ends_at_minute" > "starts_at_minute")
);

CREATE UNIQUE INDEX "rooms_college_id_code_key" ON "rooms"("college_id", "code");
CREATE INDEX "rooms_college_id_type_is_active_idx" ON "rooms"("college_id", "type", "is_active");
CREATE INDEX "rooms_branch_id_idx" ON "rooms"("branch_id");
CREATE UNIQUE INDEX "schedule_days_college_id_day_of_week_key" ON "schedule_days"("college_id", "day_of_week");
CREATE UNIQUE INDEX "period_slots_college_id_sequence_key" ON "period_slots"("college_id", "sequence");
CREATE INDEX "period_slots_college_id_type_idx" ON "period_slots"("college_id", "type");

ALTER TABLE "rooms" ADD CONSTRAINT "rooms_college_id_fkey"
  FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "schedule_days" ADD CONSTRAINT "schedule_days_college_id_fkey"
  FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "period_slots" ADD CONSTRAINT "period_slots_college_id_fkey"
  FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
