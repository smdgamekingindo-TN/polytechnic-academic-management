-- CreateTable
CREATE TABLE "assessment_questions" (
    "id" UUID NOT NULL,
    "assessment_id" UUID NOT NULL,
    "question_number" INTEGER NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "max_marks" DECIMAL(8,2) NOT NULL,
    "course_outcome_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assessment_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_mark_entries" (
    "id" UUID NOT NULL,
    "assessment_question_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "marks" DECIMAL(8,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "question_mark_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assessment_questions_assessment_id_question_number_idx" ON "assessment_questions"("assessment_id", "question_number");

-- CreateIndex
CREATE INDEX "assessment_questions_course_outcome_id_idx" ON "assessment_questions"("course_outcome_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_questions_assessment_id_question_number_key" ON "assessment_questions"("assessment_id", "question_number");

-- CreateIndex
CREATE INDEX "question_mark_entries_student_id_assessment_question_id_idx" ON "question_mark_entries"("student_id", "assessment_question_id");

-- CreateIndex
CREATE UNIQUE INDEX "question_mark_entries_assessment_question_id_student_id_key" ON "question_mark_entries"("assessment_question_id", "student_id");

-- AddForeignKey
ALTER TABLE "assessment_questions" ADD CONSTRAINT "assessment_questions_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_questions" ADD CONSTRAINT "assessment_questions_course_outcome_id_fkey" FOREIGN KEY ("course_outcome_id") REFERENCES "course_outcomes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_mark_entries" ADD CONSTRAINT "question_mark_entries_assessment_question_id_fkey" FOREIGN KEY ("assessment_question_id") REFERENCES "assessment_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_mark_entries" ADD CONSTRAINT "question_mark_entries_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
