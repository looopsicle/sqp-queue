-- AlterTable
ALTER TABLE "VisitorTicket"
ADD COLUMN "completedSubActivitiesJson" TEXT NOT NULL DEFAULT '[]',
ADD COLUMN "usedAt" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "StaffAccount"
ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
