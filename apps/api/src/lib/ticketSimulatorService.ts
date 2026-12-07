import { prisma } from "./prisma.js";
import {
  AttractionId,
  DbVisitorTicket,
  WorkerSimulationConcurrency,
  WorkerSimulationMode,
  WorkerSimulationReport,
} from "../data/dbTypes.js";
import {
  addTicketsToAccount,
  claimWorkerQrToAccount,
  createWorkerQrTicket,
  generateWorkerQrPngFile,
  updateAccountTicketAction,
} from "./prismaDbStore.js";
import {
  isQrCapableAttraction,
  resolveParticipantCapConfig,
} from "./workerRules.js";

const SIMULATOR_ACCOUNT_ID = "guest-simulator";

const SIMULATED_NAMES = [
  "Andi Pratama",
  "Siti Nurhaliza",
  "Budi Santoso",
  "Dewi Kartika",
  "Rizky Ramadhan",
  "Nadia Putri",
  "Fajar Nugroho",
  "Citra Lestari",
  "Dimas Saputra",
  "Tania Wijaya",
];

interface SingleTicketSimOutcome {
  ok: boolean;
  latencyMs: number;
  createdQr: boolean;
  claimed: boolean;
  queued: boolean;
  reference?: string;
  claimCode?: string;
  error?: string;
}

async function ensureSimulatorAccount(): Promise<void> {
  await prisma.account.upsert({
    where: { id: SIMULATOR_ACCOUNT_ID },
    update: {},
    create: {
      id: SIMULATOR_ACCOUNT_ID,
      username: "guest_simulator",
      fullName: "Guest",
      email: "simulator@guest.sqpqueue.local",
      phone: "",
      passwordHash: "guest-simulator-locked",
      isGuest: true,
    },
  });
}

function buildSimulatedWallClimbingTicket(
  simReceipt: string,
  holderName: string,
  idx: number
): DbVisitorTicket {
  const numSuffix = String(10 + (idx % 90)).padStart(2, "0");
  return {
    id: `tkt-sim-wc-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
    accountId: SIMULATOR_ACCOUNT_ID,
    receiptId: simReceipt,
    attractionId: "wall-climbing",
    attractionName: "Wall Climbing",
    cardThumbImage: "/assets/visitor/wall-climbing.png",
    myTicketsIllustration: "/assets/visitor/ticket-wall-climbing.png",
    myTicketsBg: "#FFFFFF",
    guestSummaryHome: "1 Person",
    guestSummaryMyTickets: "1 Ticket • 1 Guest",
    holderName,
    membersLabel: "1 Member",
    validDateLine1: "valid today",
    validDateLine2: "08.00 - 18.00",
    includes: [
      "1 climber free admission (Simulated)",
      "Full safety harness & helmet rental",
    ],
    queueStatus: "not_joined",
    queuePosition: `W1N${numSuffix}`,
    queueNodes: ["W1N06", "W1N07", "YOU"],
    estimatedBoardingTime: "16:45",
    joinedQueueAt: "15.30",
    createdAt: new Date().toISOString(),
  };
}

async function simulateSingleTicket(params: {
  index: number;
  batchStamp: string;
  attractionId: AttractionId;
  mode: WorkerSimulationMode;
  maxCap: number;
  staffUsername: string;
  staffAccountId: string;
}): Promise<SingleTicketSimOutcome> {
  const startMs = Date.now();
  const { index, batchStamp, attractionId, mode, maxCap } = params;
  const randHex = Math.floor(1000 + Math.random() * 9000);
  const simReceipt = `SIM-${batchStamp}-${String(index + 1).padStart(
    2,
    "0"
  )}-${randHex}`;
  const holderName = `${SIMULATED_NAMES[index % SIMULATED_NAMES.length]} (Sim)`;

  try {
    if (!isQrCapableAttraction(attractionId)) {
      const ticket = buildSimulatedWallClimbingTicket(
        simReceipt,
        holderName,
        index
      );
      const addRes = await addTicketsToAccount({
        accountId: SIMULATOR_ACCOUNT_ID,
        tickets: [ticket],
      });
      if (!addRes.ok) {
        return {
          ok: false,
          latencyMs: Date.now() - startMs,
          createdQr: false,
          claimed: false,
          queued: false,
          error: addRes.error || "Gagal membuat tiket simulasi Wall Climbing.",
        };
      }

      if (mode === "full-queue") {
        const joinRes = await updateAccountTicketAction({
          accountId: SIMULATOR_ACCOUNT_ID,
          ticketId: ticket.id,
          action: "join_queue",
        });
        if (!joinRes.ok) {
          return {
            ok: false,
            latencyMs: Date.now() - startMs,
            createdQr: false,
            claimed: true,
            queued: false,
            reference: simReceipt,
            error: joinRes.error || "Gagal masuk antrean simulasi.",
          };
        }
        return {
          ok: true,
          latencyMs: Date.now() - startMs,
          createdQr: false,
          claimed: true,
          queued: true,
          reference: joinRes.ticket?.queuePosition || simReceipt,
        };
      }

      return {
        ok: true,
        latencyMs: Date.now() - startMs,
        createdQr: false,
        claimed: true,
        queued: false,
        reference: simReceipt,
      };
    }

    // QR-capable rides: sqp-express & adventure-ropes
    const totalPeople = 1 + (index % Math.max(1, Math.min(4, maxCap)));
    const adultCount = Math.max(1, Math.ceil(totalPeople / 2));
    const childCount = Math.max(0, totalPeople - adultCount);

    const qrRes = await createWorkerQrTicket({
      posReceiptNumber: simReceipt,
      attractionId,
      adultCount,
      childCount,
      issuedByWorker: params.staffUsername,
      staffAccountId: params.staffAccountId,
    });

    if (!qrRes.ok || !qrRes.qr) {
      return {
        ok: false,
        latencyMs: Date.now() - startMs,
        createdQr: false,
        claimed: false,
        queued: false,
        error: qrRes.error || "Gagal menerbitkan QR simulasi.",
      };
    }

    if (mode === "qr-only") {
      return {
        ok: true,
        latencyMs: Date.now() - startMs,
        createdQr: true,
        claimed: false,
        queued: false,
        reference: qrRes.qr.claimCode,
        claimCode: qrRes.qr.claimCode,
      };
    }

    const claimRes = await claimWorkerQrToAccount({
      accountId: SIMULATOR_ACCOUNT_ID,
      claimCode: qrRes.qr.claimCode,
    });
    if (!claimRes.ok || !claimRes.ticket) {
      return {
        ok: false,
        latencyMs: Date.now() - startMs,
        createdQr: true,
        claimed: false,
        queued: false,
        reference: qrRes.qr.claimCode,
        claimCode: qrRes.qr.claimCode,
        error: claimRes.error || "Gagal mengklaim QR simulasi.",
      };
    }

    if (mode === "claim-only") {
      return {
        ok: true,
        latencyMs: Date.now() - startMs,
        createdQr: true,
        claimed: true,
        queued: false,
        reference: qrRes.qr.claimCode,
        claimCode: qrRes.qr.claimCode,
      };
    }

    const joinRes = await updateAccountTicketAction({
      accountId: SIMULATOR_ACCOUNT_ID,
      ticketId: claimRes.ticket.id,
      action: "join_queue",
    });
    if (!joinRes.ok) {
      return {
        ok: false,
        latencyMs: Date.now() - startMs,
        createdQr: true,
        claimed: true,
        queued: false,
        reference: qrRes.qr.claimCode,
        claimCode: qrRes.qr.claimCode,
        error: joinRes.error || "Gagal masuk antrean simulasi.",
      };
    }

    return {
      ok: true,
      latencyMs: Date.now() - startMs,
      createdQr: true,
      claimed: true,
      queued: true,
      reference: joinRes.ticket?.queuePosition || qrRes.qr.claimCode,
      claimCode: qrRes.qr.claimCode,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - startMs,
      createdQr: false,
      claimed: false,
      queued: false,
      error: err instanceof Error ? err.message : "Unexpected simulation error",
    };
  }
}

/**
 * Automatically generates a batch of simulated tickets (and optionally claims +
 * joins the virtual queue) for functional and reliability/stress testing.
 */
export async function simulateTicketBatch(input: {
  attractionId: AttractionId;
  count?: number | undefined;
  mode?: WorkerSimulationMode | undefined;
  concurrency?: WorkerSimulationConcurrency | undefined;
  staffUsername: string;
  staffAccountId: string;
  targetOrigin?: string | undefined;
}): Promise<WorkerSimulationReport> {
  const requested = Math.max(1, Math.min(50, Math.floor(input.count ?? 5)));
  const mode: WorkerSimulationMode =
    input.mode === "qr-only" || input.mode === "claim-only"
      ? input.mode
      : "full-queue";
  const concurrency: WorkerSimulationConcurrency =
    input.concurrency === "parallel" ? "parallel" : "sequential";

  await ensureSimulatorAccount();

  const rideCfg = await prisma.rideOperationalConfig.findUnique({
    where: { id: input.attractionId },
  });
  const capCfg = resolveParticipantCapConfig(
    input.attractionId,
    rideCfg ?? undefined
  );

  const batchStart = Date.now();
  const batchStamp = String(batchStart).slice(-6);

  const outcomes: SingleTicketSimOutcome[] = [];
  if (concurrency === "parallel") {
    const settled = await Promise.all(
      Array.from({ length: requested }, (_, idx) =>
        simulateSingleTicket({
          index: idx,
          batchStamp,
          attractionId: input.attractionId,
          mode,
          maxCap: capCfg.maxParticipantsCap,
          staffUsername: input.staffUsername,
          staffAccountId: input.staffAccountId,
        })
      )
    );
    outcomes.push(...settled);
  } else {
    for (let idx = 0; idx < requested; idx++) {
      const one = await simulateSingleTicket({
        index: idx,
        batchStamp,
        attractionId: input.attractionId,
        mode,
        maxCap: capCfg.maxParticipantsCap,
        staffUsername: input.staffUsername,
        staffAccountId: input.staffAccountId,
      });
      outcomes.push(one);
    }
  }

  // Generate QR PNG assets for the first 10 QR-only tickets so they can be scanned right away
  if (mode === "qr-only" && input.targetOrigin) {
    const claimCodes = outcomes
      .map((o) => o.claimCode)
      .filter((c): c is string => Boolean(c))
      .slice(0, 10);
    await Promise.all(
      claimCodes.map((code) =>
        generateWorkerQrPngFile(code, input.targetOrigin).catch(() => undefined)
      )
    );
  }

  const totalDurationMs = Math.max(1, Date.now() - batchStart);
  const latencies = outcomes.map((o) => o.latencyMs);
  const minLatencyMs = latencies.length > 0 ? Math.min(...latencies) : 0;
  const maxLatencyMs = latencies.length > 0 ? Math.max(...latencies) : 0;
  const avgLatencyMs =
    latencies.length > 0
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : 0;
  const succeededCount = outcomes.filter((o) => o.ok).length;
  const failedCount = outcomes.length - succeededCount;

  const uniqueErrors = Array.from(
    new Set(
      outcomes
        .map((o) => o.error)
        .filter((e): e is string => Boolean(e))
    )
  ).slice(0, 5);

  return {
    attractionId: input.attractionId,
    mode,
    concurrency,
    requested,
    succeededCount,
    failedCount,
    createdQrCount: outcomes.filter((o) => o.createdQr).length,
    claimedCount: outcomes.filter((o) => o.claimed).length,
    queuedCount: outcomes.filter((o) => o.queued).length,
    totalDurationMs,
    minLatencyMs,
    avgLatencyMs,
    maxLatencyMs,
    throughputPerSec: Number(
      ((succeededCount / totalDurationMs) * 1000).toFixed(2)
    ),
    sampleReferences: outcomes
      .map((o) => o.reference)
      .filter((r): r is string => Boolean(r))
      .slice(0, 6),
    errors: uniqueErrors,
    timestampIso: new Date().toISOString(),
  };
}

/**
 * Removes synthetic SIM- tickets, queue entries, and QR codes created during
 * simulation for a given attraction without touching real visitor data.
 */
export async function clearSimulatedTickets(
  attractionId: AttractionId
): Promise<{
  deletedQueueEntries: number;
  deletedVisitorTickets: number;
  deletedQrTickets: number;
}> {
  const simTickets = await prisma.visitorTicket.findMany({
    where: {
      attractionId,
      OR: [
        { accountId: SIMULATOR_ACCOUNT_ID },
        { receiptId: { startsWith: "SIM-" } },
      ],
    },
    select: { id: true },
  });
  const simTicketIds = simTickets.map((t) => t.id);

  const [delQueue, delVisitor, delQr] = await prisma.$transaction([
    prisma.workerQueueEntry.deleteMany({
      where: {
        attractionId,
        OR: [
          ...(simTicketIds.length > 0
            ? [{ visitorTicketId: { in: simTicketIds } }]
            : []),
          { participantName: { endsWith: "(Sim)" } },
        ],
      },
    }),
    prisma.visitorTicket.deleteMany({
      where: {
        attractionId,
        OR: [
          { accountId: SIMULATOR_ACCOUNT_ID },
          { receiptId: { startsWith: "SIM-" } },
        ],
      },
    }),
    prisma.workerQrTicket.deleteMany({
      where: {
        attractionId,
        posReceiptNumber: { startsWith: "SIM-" },
      },
    }),
  ]);

  return {
    deletedQueueEntries: delQueue.count,
    deletedVisitorTickets: delVisitor.count,
    deletedQrTickets: delQr.count,
  };
}
