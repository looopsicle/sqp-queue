@'
-- Allow Queue Pass to exist before being claimed.
ALTER TABLE "queue_pass"
DROP CONSTRAINT "queue_pass_owner_check";

ALTER TABLE "queue_pass"
ADD CONSTRAINT "queue_pass_owner_check"
CHECK (
    "user_id" IS NULL OR "guest_session_id" IS NULL
);
'@ | Set-Content -Path "prisma/migrations/$migrationName/migration.sql" -Encoding Ascii