ALTER TABLE "WorkerQrTicket" ADD COLUMN "creationSource" TEXT NOT NULL DEFAULT 'POS_MANUAL';

UPDATE "WorkerQrTicket"
SET "creationSource" = 'BUNDLING_MANUAL'
WHERE "bundlingName" IS NOT NULL OR "posReceiptNumber" LIKE 'BNDL-%';

UPDATE "WorkerQrTicket"
SET "creationSource" = 'ADMIN_MANUAL'
WHERE "issuedByWorker" = 'admin.sqp' AND "bundlingName" IS NULL;
