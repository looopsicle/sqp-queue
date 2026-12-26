import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";
import {
  INITIAL_HISTORY_TICKETS,
  INITIAL_TICKETS,
} from "../src/data/dbTypes.js";
import {
  computeSameDayExpiryWib,
  hashPassword,
} from "../src/lib/workerRules.js";

async function seed() {
  const sameDayExpiry = computeSameDayExpiryWib(new Date());
  const defaultStaffPassHash = hashPassword("sqpstaff123");

  // 1. Seed 3 single-ride StaffAccount users (Figma 4:3 role lock)
  const staffSeeds = [
    {
      id: "stf-sqp-express",
      username: "kevin.sqp",
      email: "kevin.sqp@sqpqueue.local",
      fullName: "Kevin Pratama",
      employeeCode: "SQP-STF-001",
      assignedAttractionId: "sqp-express",
      avatarUrl: "/assets/visitor/avatar-sqp-express.png",
    },
    {
      id: "stf-adventure-ropes",
      username: "raka.rope",
      email: "raka.rope@sqpqueue.local",
      fullName: "Raka Wijaya",
      employeeCode: "SQP-STF-002",
      assignedAttractionId: "adventure-ropes",
      avatarUrl: "/assets/visitor/avatar-adventure-ropes.png",
    },
    {
      id: "stf-wall-climbing",
      username: "sari.climb",
      email: "sari.climb@sqpqueue.local",
      fullName: "Sari Lestari",
      employeeCode: "SQP-STF-003",
      assignedAttractionId: "wall-climbing",
      avatarUrl: "/assets/visitor/ticket-wall-climbing.png",
    },
  ];

  for (const s of staffSeeds) {
    await prisma.staffAccount.upsert({
      where: { username: s.username },
      update: {
        email: s.email,
        fullName: s.fullName,
        employeeCode: s.employeeCode,
        assignedAttractionId: s.assignedAttractionId,
        avatarUrl: s.avatarUrl,
        isActive: true,
      },
      create: {
        ...s,
        passwordHash: defaultStaffPassHash,
        isActive: true,
      },
    });
  }

  // 1b. Seed dedicated Park-Wide Admin / Supervisor account (/admin)
  const defaultAdminPassHash = hashPassword("sqpadmin123");
  await prisma.staffAccount.upsert({
    where: { username: "admin.sqp" },
    update: {
      email: "admin@sqppark.local",
      fullName: "Admin Operasional SQP",
      employeeCode: "SQP-ADM-001",
      assignedAttractionId: "all",
      avatarUrl: "/assets/visitor/sqp-park-logo.png",
      isActive: true,
    },
    create: {
      id: "stf-admin-sqp",
      username: "admin.sqp",
      email: "admin@sqppark.local",
      fullName: "Admin Operasional SQP",
      employeeCode: "SQP-ADM-001",
      assignedAttractionId: "all",
      passwordHash: defaultAdminPassHash,
      avatarUrl: "/assets/visitor/sqp-park-logo.png",
      isActive: true,
    },
  });

  // 2. Seed 3 RideOperationalConfig rows (BUKA | JEDA | TUTUP live sync)
  const rideConfigs = [
    {
      id: "sqp-express",
      displayName: "SQP Express",
      operationalStatus: "BUKA",
      activeBatchCode: "B-012",
      nextBatchSeq: 15,
    },
    {
      id: "adventure-ropes",
      displayName: "Adventure Rope",
      operationalStatus: "BUKA",
      activeBatchCode: "R-008",
      nextBatchSeq: 11,
    },
    {
      id: "wall-climbing",
      displayName: "Wall Climbing",
      operationalStatus: "BUKA",
      activeBatchCode: "A-017",
      nextBatchSeq: 20,
    },
  ];

  for (const cfg of rideConfigs) {
    await prisma.rideOperationalConfig.upsert({
      where: { id: cfg.id },
      update: {},
      create: cfg,
    });
  }

  // 3. Seed Visitor POC Accounts (preserve legacy POC UX)
  const visitorAccounts = [
    {
      id: "acc-kevcak",
      username: "Kevcak",
      fullName: "Kevin Cakrun",
      email: "kevinCakrun@gmail.com",
      phone: "+62 812-8890-4512",
      passwordHash: "sqp12345",
      isGuest: false,
    },
    {
      id: "acc-james",
      username: "JamesW",
      fullName: "James Wijaya",
      email: "james.wijaya@gmail.com",
      phone: "+62 811-2345-6789",
      passwordHash: "sqp12345",
      isGuest: false,
    },
    {
      id: "acc-guest",
      username: "Guest",
      fullName: "Guest",
      email: "guest@sqpqueue.local",
      phone: "",
      passwordHash: "",
      isGuest: true,
    },
  ];

  for (const acc of visitorAccounts) {
    await prisma.account.upsert({
      where: { id: acc.id },
      update: {},
      create: acc,
    });
  }

  // 4. Seed Visitor initial active & history tickets if Kevcak has none yet
  const existingTicketCount = await prisma.visitorTicket.count({
    where: { accountId: "acc-kevcak" },
  });
  if (existingTicketCount === 0) {
    for (const t of [...INITIAL_TICKETS, ...INITIAL_HISTORY_TICKETS]) {
      await prisma.visitorTicket.create({
        data: {
          id: t.id,
          accountId: "acc-kevcak",
          receiptId: t.receiptId,
          orderRef: t.orderRef ?? null,
          attractionId: t.attractionId,
          attractionName: t.attractionName,
          guestSummaryHome: t.guestSummaryHome,
          guestSummaryMyTickets: t.guestSummaryMyTickets,
          holderName: "Kevcak",
          membersLabel: t.membersLabel,
          validDateLine1: t.validDateLine1,
          validDateLine2: t.validDateLine2,
          includesJson: JSON.stringify(t.includes),
          queueStatus: t.queueStatus,
          queuePosition: t.queuePosition,
          queueNodesJson: JSON.stringify(t.queueNodes),
          estimatedBoardingTime: t.estimatedBoardingTime,
          joinedQueueAt: t.joinedQueueAt,
          usedDateText: t.usedDateText ?? null,
          expiresAt: t.queueStatus === "used" ? null : sameDayExpiry,
        },
      });
    }

    const jamesFirst = INITIAL_TICKETS[0];
    if (jamesFirst) {
      await prisma.visitorTicket.upsert({
        where: { id: "tkt-james-wall-climbing" },
        update: {},
        create: {
          id: "tkt-james-wall-climbing",
          accountId: "acc-james",
          receiptId: jamesFirst.receiptId,
          orderRef: jamesFirst.orderRef ?? null,
          attractionId: jamesFirst.attractionId,
          attractionName: jamesFirst.attractionName,
          guestSummaryHome: jamesFirst.guestSummaryHome,
          guestSummaryMyTickets: jamesFirst.guestSummaryMyTickets,
          holderName: "JamesW",
          membersLabel: jamesFirst.membersLabel,
          validDateLine1: jamesFirst.validDateLine1,
          validDateLine2: jamesFirst.validDateLine2,
          includesJson: JSON.stringify(jamesFirst.includes),
          queueStatus: jamesFirst.queueStatus,
          queuePosition: jamesFirst.queuePosition,
          queueNodesJson: JSON.stringify(jamesFirst.queueNodes),
          estimatedBoardingTime: jamesFirst.estimatedBoardingTime,
          joinedQueueAt: jamesFirst.joinedQueueAt,
          usedDateText: jamesFirst.usedDateText ?? null,
          expiresAt: sameDayExpiry,
        },
      });
    }
  }

  // 5. Seed initial WorkerQrTicket entries if empty
  const existingQrCount = await prisma.workerQrTicket.count();
  if (existingQrCount === 0) {
    await prisma.workerQrTicket.createMany({
      data: [
        {
          id: "wqr-seed-express-1",
          claimCode: "SQP-CLAIM-3569-EXPRESS-00001",
          posReceiptNumber: "3569",
          attractionId: "sqp-express",
          attractionName: "SQP Express",
          activityName: "SQP Express",
          adultCount: 2,
          childCount: 1,
          totalParticipants: 3,
          status: "AVAILABLE",
          issuedByWorker: "kevin.sqp",
          expiresAt: sameDayExpiry,
        },
        {
          id: "wqr-seed-rope-1",
          claimCode: "SQP-CLAIM-4821-ROPE-00002",
          posReceiptNumber: "4821",
          attractionId: "adventure-ropes",
          attractionName: "Adventure Ropes",
          activityName: "Roll Glider",
          adultCount: 2,
          childCount: 0,
          totalParticipants: 2,
          status: "AVAILABLE",
          issuedByWorker: "raka.rope",
          expiresAt: sameDayExpiry,
        },
      ],
      skipDuplicates: true,
    });
  }

  // 6. Seed WorkerQueueEntry rows if empty
  const existingQueueCount = await prisma.workerQueueEntry.count();
  if (existingQueueCount === 0) {
    await prisma.workerQueueEntry.createMany({
      data: [
        // SQP Express (193:3974)
        {
          attractionId: "sqp-express",
          batchCode: "Batch 012",
          ticketNumber: "B-012",
          participantName: "Kevin & Sabrina",
          partySize: 3,
          status: "CALLED",
          calledAt: new Date(),
        },
        {
          attractionId: "sqp-express",
          batchCode: "Batch 013",
          ticketNumber: "B-013",
          participantName: "Kevin Kris",
          partySize: 2,
          status: "QUEUED",
        },
        {
          attractionId: "sqp-express",
          batchCode: "Batch 014",
          ticketNumber: "B-014",
          participantName: "Cakra",
          partySize: 4,
          status: "QUEUED",
        },
        // Adventure Rope (193:4239)
        {
          attractionId: "adventure-ropes",
          batchCode: "Batch 008",
          ticketNumber: "R-008",
          participantName: "Nadia & Riko",
          partySize: 2,
          status: "CALLED",
          calledAt: new Date(),
        },
        {
          attractionId: "adventure-ropes",
          batchCode: "Batch 009",
          ticketNumber: "R-009",
          participantName: "Farhan",
          partySize: 2,
          status: "QUEUED",
        },
        {
          attractionId: "adventure-ropes",
          batchCode: "Batch 010",
          ticketNumber: "R-010",
          participantName: "Dina & Sinta",
          partySize: 3,
          status: "QUEUED",
        },
        // Wall Climbing (193:4504)
        {
          attractionId: "wall-climbing",
          batchCode: "Slot 017",
          ticketNumber: "A-017",
          participantName: "Bima",
          partySize: 1,
          status: "CALLED",
          calledAt: new Date(),
        },
        {
          attractionId: "wall-climbing",
          batchCode: "Slot 018",
          ticketNumber: "A-018",
          participantName: "Salsa",
          partySize: 1,
          status: "QUEUED",
        },
        {
          attractionId: "wall-climbing",
          batchCode: "Slot 019",
          ticketNumber: "A-019",
          participantName: "Andre",
          partySize: 2,
          status: "QUEUED",
        },
      ],
    });
  }

  // 7. Seed initial WorkerActivityLog entries per ride if empty
  const existingLogCount = await prisma.workerActivityLog.count();
  if (existingLogCount === 0) {
    await prisma.workerActivityLog.createMany({
      data: [
        {
          attractionId: "sqp-express",
          staffAccountId: "stf-sqp-express",
          category: "QR_ISSUED",
          referenceCode: "REF-3569",
          summary: "Tiket diterbitkan (3 peserta)",
          statusBadge: "AVAILABLE",
        },
        {
          attractionId: "sqp-express",
          staffAccountId: "stf-sqp-express",
          category: "BATCH_EVENT",
          referenceCode: "B-011",
          summary: "Antrean diselesaikan",
          statusBadge: "COMPLETED",
        },
        {
          attractionId: "sqp-express",
          staffAccountId: "stf-sqp-express",
          category: "BATCH_EVENT",
          referenceCode: "B-010",
          summary: "Tidak hadir saat dipanggil",
          statusBadge: "MISSED",
        },
        {
          attractionId: "adventure-ropes",
          staffAccountId: "stf-adventure-ropes",
          category: "QR_ISSUED",
          referenceCode: "REF-4821",
          summary: "Tiket Roll Glider diterbitkan (2 peserta)",
          statusBadge: "AVAILABLE",
        },
        {
          attractionId: "wall-climbing",
          staffAccountId: "stf-wall-climbing",
          category: "BATCH_EVENT",
          referenceCode: "A-016",
          summary: "Sesi Free Pass diselesaikan",
          statusBadge: "COMPLETED",
        },
      ],
    });
  }

  console.log("Worker Portal v2 PostgreSQL seed completed.");
}

seed()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
