#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${SOURCE_DATABASE_URL:-}" || -z "${TARGET_DATABASE_URL:-}" ]]; then
  echo "Usage: SOURCE_DATABASE_URL=... TARGET_DATABASE_URL=... $0" >&2
  exit 1
fi

strip_prisma_schema_param() {
  local url="$1"
  echo "$url" | sed -E 's/([?&])schema=[^&]*&?/\1/g; s/[?&]$//'
}

PG_SRC="$(strip_prisma_schema_param "$SOURCE_DATABASE_URL")"
PG_DST="$(strip_prisma_schema_param "$TARGET_DATABASE_URL")"

DUMP_FILE="$(mktemp /tmp/pams_drill_XXXXXX.dump)"
trap 'rm -f "$DUMP_FILE"' EXIT

echo "1. Dumping source database..."
pg_dump -Fc "$PG_SRC" -f "$DUMP_FILE"
ls -lh "$DUMP_FILE"

echo "2. Restoring into target database..."
pg_restore --clean --if-exists --no-owner -d "$PG_DST" "$DUMP_FILE"

echo "3. Verifying Prisma migration status on restored database..."
DATABASE_URL="$TARGET_DATABASE_URL" npx prisma migrate status

echo "Backup and restore drill PASSED."
