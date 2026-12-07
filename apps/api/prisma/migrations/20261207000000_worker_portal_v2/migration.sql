-- DropForeignKey
ALTER TABLE "notification" DROP CONSTRAINT "notification_guest_session_id_fkey";

-- DropForeignKey
ALTER TABLE "notification" DROP CONSTRAINT "notification_user_id_fkey";

-- DropForeignKey
ALTER TABLE "push_subscription" DROP CONSTRAINT "push_subscription_guest_session_id_fkey";

-- DropForeignKey
ALTER TABLE "push_subscription" DROP CONSTRAINT "push_subscription_user_id_fkey";

-- DropForeignKey
ALTER TABLE "queue_entry" DROP CONSTRAINT "queue_entry_guest_session_id_fkey";

-- DropForeignKey
ALTER TABLE "queue_entry" DROP CONSTRAINT "queue_entry_user_id_fkey";

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "passwordHash" TEXT NOT NULL,
    "isGuest" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerQrTicket" (
    "id" TEXT NOT NULL,
    "claimCode" TEXT NOT NULL,
    "posReceiptNumber" TEXT NOT NULL,
    "attractionId" TEXT NOT NULL,
    "attractionName" TEXT NOT NULL,
    "activityName" TEXT NOT NULL,
    "bundlingName" TEXT,
    "adultCount" INTEGER NOT NULL DEFAULT 0,
    "childCount" INTEGER NOT NULL DEFAULT 0,
    "totalParticipants" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "issuedByWorker" TEXT NOT NULL,
    "claimedByAccountId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMPTZ(6),

    CONSTRAINT "WorkerQrTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VisitorTicket" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "claimCode" TEXT,
    "workerQrTicketId" TEXT,
    "receiptId" TEXT NOT NULL,
    "orderRef" TEXT,
    "attractionId" TEXT NOT NULL,
    "attractionName" TEXT NOT NULL,
    "guestSummaryHome" TEXT NOT NULL,
    "guestSummaryMyTickets" TEXT NOT NULL,
    "holderName" TEXT NOT NULL,
    "membersLabel" TEXT NOT NULL,
    "validDateLine1" TEXT NOT NULL,
    "validDateLine2" TEXT NOT NULL,
    "includesJson" TEXT NOT NULL,
    "queueStatus" TEXT NOT NULL DEFAULT 'not_joined',
    "queuePosition" TEXT NOT NULL,
    "queueNodesJson" TEXT NOT NULL,
    "estimatedBoardingTime" TEXT NOT NULL,
    "joinedQueueAt" TEXT NOT NULL,
    "usedDateText" TEXT,
    "expiresAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VisitorTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffAccount" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "employeeCode" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "assignedAttractionId" TEXT NOT NULL,
    "avatarUrl" TEXT NOT NULL DEFAULT '',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "StaffAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffSession" (
    "id" TEXT NOT NULL,
    "staffAccountId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RideOperationalConfig" (
    "id" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "operationalStatus" TEXT NOT NULL DEFAULT 'BUKA',
    "capModeOverride" TEXT,
    "maxParticipantsCap" INTEGER,
    "activeBatchCode" TEXT NOT NULL,
    "nextBatchSeq" INTEGER NOT NULL DEFAULT 13,
    "updatedByStaffId" TEXT,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "RideOperationalConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerQueueEntry" (
    "id" TEXT NOT NULL,
    "attractionId" TEXT NOT NULL,
    "batchCode" TEXT NOT NULL,
    "ticketNumber" TEXT NOT NULL,
    "participantName" TEXT NOT NULL,
    "partySize" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "visitorTicketId" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "calledAt" TIMESTAMPTZ(6),
    "completedAt" TIMESTAMPTZ(6),

    CONSTRAINT "WorkerQueueEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerTicketEditLog" (
    "id" TEXT NOT NULL,
    "workerQrTicketId" TEXT NOT NULL,
    "attractionId" TEXT NOT NULL,
    "staffAccountId" TEXT NOT NULL,
    "posReceiptNumber" TEXT NOT NULL,
    "previousAdults" INTEGER NOT NULL,
    "previousChildren" INTEGER NOT NULL,
    "newAdults" INTEGER NOT NULL,
    "newChildren" INTEGER NOT NULL,
    "reasonCategory" TEXT NOT NULL,
    "reasonNote" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkerTicketEditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerIncidentReport" (
    "id" TEXT NOT NULL,
    "attractionId" TEXT NOT NULL,
    "staffAccountId" TEXT NOT NULL,
    "workerQrTicketId" TEXT,
    "referenceNumber" TEXT NOT NULL,
    "incidentType" TEXT NOT NULL,
    "staffNotes" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING_SUPERVISOR',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMPTZ(6),

    CONSTRAINT "WorkerIncidentReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerActivityLog" (
    "id" TEXT NOT NULL,
    "attractionId" TEXT NOT NULL,
    "staffAccountId" TEXT,
    "category" TEXT NOT NULL,
    "referenceCode" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "statusBadge" TEXT NOT NULL,
    "metadataJson" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkerActivityLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Account_username_key" ON "Account"("username");

-- CreateIndex
CREATE UNIQUE INDEX "Account_email_key" ON "Account"("email");

-- CreateIndex
CREATE UNIQUE INDEX "WorkerQrTicket_claimCode_key" ON "WorkerQrTicket"("claimCode");

-- CreateIndex
CREATE UNIQUE INDEX "WorkerQrTicket_posReceiptNumber_attractionId_key" ON "WorkerQrTicket"("posReceiptNumber", "attractionId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffAccount_username_key" ON "StaffAccount"("username");

-- CreateIndex
CREATE UNIQUE INDEX "StaffAccount_email_key" ON "StaffAccount"("email");

-- CreateIndex
CREATE UNIQUE INDEX "StaffAccount_employeeCode_key" ON "StaffAccount"("employeeCode");

-- CreateIndex
CREATE INDEX "StaffAccount_assignedAttractionId_idx" ON "StaffAccount"("assignedAttractionId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffSession_tokenHash_key" ON "StaffSession"("tokenHash");

-- CreateIndex
CREATE INDEX "StaffSession_staffAccountId_idx" ON "StaffSession"("staffAccountId");

-- CreateIndex
CREATE INDEX "WorkerQueueEntry_attractionId_status_idx" ON "WorkerQueueEntry"("attractionId", "status");

-- CreateIndex
CREATE INDEX "WorkerTicketEditLog_attractionId_createdAt_idx" ON "WorkerTicketEditLog"("attractionId", "createdAt");

-- CreateIndex
CREATE INDEX "WorkerIncidentReport_attractionId_createdAt_idx" ON "WorkerIncidentReport"("attractionId", "createdAt");

-- CreateIndex
CREATE INDEX "WorkerActivityLog_attractionId_createdAt_idx" ON "WorkerActivityLog"("attractionId", "createdAt");

-- AddForeignKey
ALTER TABLE "queue_entry" ADD CONSTRAINT "queue_entry_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_entry" ADD CONSTRAINT "queue_entry_guest_session_id_fkey" FOREIGN KEY ("guest_session_id") REFERENCES "guest_session"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification" ADD CONSTRAINT "notification_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification" ADD CONSTRAINT "notification_guest_session_id_fkey" FOREIGN KEY ("guest_session_id") REFERENCES "guest_session"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_guest_session_id_fkey" FOREIGN KEY ("guest_session_id") REFERENCES "guest_session"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerQrTicket" ADD CONSTRAINT "WorkerQrTicket_claimedByAccountId_fkey" FOREIGN KEY ("claimedByAccountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitorTicket" ADD CONSTRAINT "VisitorTicket_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffSession" ADD CONSTRAINT "StaffSession_staffAccountId_fkey" FOREIGN KEY ("staffAccountId") REFERENCES "StaffAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerTicketEditLog" ADD CONSTRAINT "WorkerTicketEditLog_workerQrTicketId_fkey" FOREIGN KEY ("workerQrTicketId") REFERENCES "WorkerQrTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerTicketEditLog" ADD CONSTRAINT "WorkerTicketEditLog_staffAccountId_fkey" FOREIGN KEY ("staffAccountId") REFERENCES "StaffAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerIncidentReport" ADD CONSTRAINT "WorkerIncidentReport_staffAccountId_fkey" FOREIGN KEY ("staffAccountId") REFERENCES "StaffAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerIncidentReport" ADD CONSTRAINT "WorkerIncidentReport_workerQrTicketId_fkey" FOREIGN KEY ("workerQrTicketId") REFERENCES "WorkerQrTicket"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerActivityLog" ADD CONSTRAINT "WorkerActivityLog_staffAccountId_fkey" FOREIGN KEY ("staffAccountId") REFERENCES "StaffAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
