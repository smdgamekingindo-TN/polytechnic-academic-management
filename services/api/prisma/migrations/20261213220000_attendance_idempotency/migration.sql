ALTER TABLE "attendance_sessions" ADD COLUMN "client_request_id" UUID;
CREATE UNIQUE INDEX "attendance_sessions_client_request_id_key" ON "attendance_sessions"("client_request_id");
