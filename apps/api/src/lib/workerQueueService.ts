import { prisma } from "./prisma.js";
import {
  AttractionId,
  RideOperationalStatus,
  WorkerQueueEntryRecord,
} from "../data/dbTypes.js";
import { RIDE_METADATA } from "./workerRules.js";
import { resolveEffectiveRideVisitMode } from "./superAdminCatalog.js";

function mapQueueEntry(row: {
  id: string;
  attractionId: string;
  batchCode: string;
  ticketNumber: string;
  participantName: string;
  partySize: number;
  status: string;
  createdAt: Date;
  calledAt: Date | null;
  completedAt: Date | null;
}): WorkerQueueEntryRecord {
  const status =
    row.status === "CALLED" ||
    row.status === "COMPLETED" ||
    row.status === "MISSED"
      ? row.status
      : "QUEUED";

  return {
    id: row.id,
    attractionId: row.attractionId as AttractionId,
    batchCode: row.batchCode,
    ticketNumber: row.ticketNumber,
    participantName: row.participantName,
    partySize: row.partySize,
    status,
    createdAt: row.createdAt.toISOString(),
    calledAt: row.calledAt ? row.calledAt.toISOString() : undefined,
    completedAt: row.completedAt ? row.completedAt.toISOString() : undefined,
  };
}

export async function getRideQueueSnapshot(attractionId: AttractionId): Promise<{
  operationalStatus: RideOperationalStatus;
  activeBatchCode: string;
  nextBatchCode: string;
  waitingBatchCount: number;
  calledCount: number;
  entries: WorkerQueueEntryRecord[];
}> {
  const [config, rows] = await Promise.all([
    prisma.rideOperationalConfig.findUnique({ where: { id: attractionId } }),
    prisma.workerQueueEntry.findMany({
      where: { attractionId },
      orderBy: [{ createdAt: "asc" }],
      take: 40,
    }),
  ]);

  const opStatus: RideOperationalStatus =
    config?.operationalStatus === "JEDA" ||
    config?.operationalStatus === "TUTUP"
      ? config.operationalStatus
      : "BUKA";

  const activeRows = rows.filter(
    (r) => r.status === "CALLED" || r.status === "QUEUED"
  );
  const calledRow = activeRows.find((r) => r.status === "CALLED");
  const nextQueuedRow = activeRows.find((r) => r.status === "QUEUED");
  const waitingCount = activeRows.filter((r) => r.status === "QUEUED").length;

  const prefix = RIDE_METADATA[attractionId].batchPrefix;
  const activeBatchCode =
    calledRow?.ticketNumber ||
    config?.activeBatchCode ||
    `${prefix}-012`;
  const nextBatchCode = nextQueuedRow?.ticketNumber || "-";

  return {
    operationalStatus: opStatus,
    activeBatchCode,
    nextBatchCode,
    waitingBatchCount: waitingCount,
    calledCount: activeRows.filter((r) => r.status === "CALLED").length,
    entries: activeRows.map(mapQueueEntry),
  };
}

export async function setRideOperationalStatus(input: {
  attractionId: AttractionId;
  status: RideOperationalStatus;
  staffAccountId: string;
}): Promise<{
  operationalStatus: RideOperationalStatus;
  activeBatchCode: string;
}> {
  const displayName = RIDE_METADATA[input.attractionId].displayName;
  const updated = await prisma.$transaction(async (tx) => {
    const cfg = await tx.rideOperationalConfig.upsert({
      where: { id: input.attractionId },
      update: {
        operationalStatus: input.status,
        updatedByStaffId: input.staffAccountId,
      },
      create: {
        id: input.attractionId,
        displayName,
        operationalStatus: input.status,
        activeBatchCode: `${RIDE_METADATA[input.attractionId].batchPrefix}-012`,
        updatedByStaffId: input.staffAccountId,
      },
    });

    await tx.workerActivityLog.create({
      data: {
        attractionId: input.attractionId,
        staffAccountId: input.staffAccountId,
        category: "QUEUE_STATUS",
        referenceCode: cfg.activeBatchCode,
        summary: `Status operasional ${displayName} diubah menjadi ${input.status}`,
        statusBadge: input.status,
      },
    });

    return cfg;
  });

  return {
    operationalStatus: updated.operationalStatus as RideOperationalStatus,
    activeBatchCode: updated.activeBatchCode,
  };
}

/**
 * Advances the active CALLED turn to COMPLETED (or MISSED when outcome="MISSED")
 * and promotes the next QUEUED entry to CALLED. When the queue is empty, can add
 * nothing and leave empty cleanly unless simulateSeedIfEmpty=true.
 */
export async function advanceRideQueueTurn(input: {
  attractionId: AttractionId;
  outcome?: "COMPLETED" | "MISSED";
  staffAccountId?: string;
}): Promise<{
  advanced: boolean;
  message: string;
  activeBatchCode: string;
}> {
  const outcome = input.outcome === "MISSED" ? "MISSED" : "COMPLETED";
  const now = new Date();

  const called = await prisma.workerQueueEntry.findFirst({
    where: { attractionId: input.attractionId, status: "CALLED" },
    orderBy: { createdAt: "asc" },
  });
  const nextQueued = await prisma.workerQueueEntry.findFirst({
    where: { attractionId: input.attractionId, status: "QUEUED" },
    orderBy: { createdAt: "asc" },
  });

  if (!called && !nextQueued) {
    const cfg = await prisma.rideOperationalConfig.findUnique({
      where: { id: input.attractionId },
    });
    return {
      advanced: false,
      message: "Tidak ada antrean aktif untuk dipanggil.",
      activeBatchCode: cfg?.activeBatchCode || "-",
    };
  }

  let newActiveCode = nextQueued?.ticketNumber || called?.ticketNumber || "-";

  await prisma.$transaction(async (tx) => {
    if (called) {
      await tx.workerQueueEntry.update({
        where: { id: called.id },
        data: { status: outcome, completedAt: now },
      });

      if (outcome === "MISSED" && called.visitorTicketId) {
        await tx.visitorTicket.updateMany({
          where: {
            id: called.visitorTicketId,
            queueStatus: { not: "used" },
          },
          data: {
            queueStatus: "not_joined",
            joinedQueueAt: "",
          },
        });
      }

      await tx.workerActivityLog.create({
        data: {
          attractionId: input.attractionId,
          staffAccountId: input.staffAccountId ?? null,
          category: "BATCH_EVENT",
          referenceCode: called.ticketNumber,
          summary:
            outcome === "MISSED"
              ? `${called.participantName} (${called.ticketNumber}) tidak hadir saat dipanggil`
              : `Antrean ${called.ticketNumber} (${called.participantName}) diselesaikan`,
          statusBadge: outcome,
        },
      });
    }

    if (nextQueued) {
      await tx.workerQueueEntry.update({
        where: { id: nextQueued.id },
        data: { status: "CALLED", calledAt: now },
      });
      newActiveCode = nextQueued.ticketNumber;
      await tx.rideOperationalConfig.update({
        where: { id: input.attractionId },
        data: { activeBatchCode: nextQueued.ticketNumber },
      });
    } else if (called) {
      // Replenish one queued turn in demo queue flow only if visitor queue hasn't supplied new ones
      newActiveCode = called.ticketNumber;
    }
  });

  return {
    advanced: true,
    message: nextQueued
      ? `Giliran ${nextQueued.ticketNumber} dipanggil (${outcome === "MISSED" ? "sebelumnya MISSED" : "sebelumnya selesai"}).`
      : `Giliran ${called?.ticketNumber} ditandai ${outcome}.`,
    activeBatchCode: newActiveCode,
  };
}

export type QueueActionType = "CALL" | "MISSED" | "COMPLETE";

/**
 * Executes an explicit queue action:
 * - CALL: batch-calls QUEUED entries up to the ride's active visit-mode capacity
 * - MISSED: marks CALLED entry/entries MISSED and resets linked VisitorTickets to not_joined
 * - COMPLETE: marks CALLED entry/entries COMPLETED
 */
export async function performRideQueueAction(input: {
  attractionId: string;
  action: QueueActionType;
  entryId?: string | undefined;
  staffAccountId?: string | undefined;
}): Promise<{
  advanced: boolean;
  message: string;
  activeBatchCode: string;
}> {
  const now = new Date();
  const cfg = await prisma.rideOperationalConfig.findUnique({
    where: { id: input.attractionId },
  });
  const currentCode = cfg?.activeBatchCode || "-";

  if (input.action === "CALL") {
    const [visitMode, calledRows, queuedRows] = await Promise.all([
      resolveEffectiveRideVisitMode(input.attractionId),
      prisma.workerQueueEntry.findMany({
        where: { attractionId: input.attractionId, status: "CALLED" },
        orderBy: { createdAt: "asc" },
      }),
      prisma.workerQueueEntry.findMany({
        where: { attractionId: input.attractionId, status: "QUEUED" },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    if (queuedRows.length === 0) {
      return {
        advanced: false,
        message: "Tidak ada antrean menunggu untuk dipanggil.",
        activeBatchCode: currentCode,
      };
    }

    const batchCap = Math.max(1, visitMode.activeBatchCapacity);
    const calledPeople = calledRows.reduce(
      (sum, r) => sum + Math.max(1, r.partySize || 1),
      0
    );
    const remaining = Math.max(0, batchCap - calledPeople);

    if (calledRows.length > 0 && remaining === 0) {
      return {
        advanced: false,
        message: `Batch panggilan sudah penuh (${calledPeople}/${batchCap} org). Tandai Selesai atau Missed terlebih dahulu.`,
        activeBatchCode: currentCode,
      };
    }

    const toCall: typeof queuedRows = [];
    let pickedPeople = 0;
    for (const entry of queuedRows) {
      const size = Math.max(1, entry.partySize || 1);
      if (pickedPeople + size <= remaining) {
        toCall.push(entry);
        pickedPeople += size;
      } else if (calledRows.length === 0 && toCall.length === 0) {
        // Always allow calling at least the first group if no one is currently CALLED
        toCall.push(entry);
        pickedPeople += size;
        break;
      } else {
        break;
      }
    }

    if (toCall.length === 0) {
      return {
        advanced: false,
        message: `Sisa slot batch (${remaining} org) tidak cukup untuk grup berikutnya.`,
        activeBatchCode: currentCode,
      };
    }

    const firstCode = toCall[0]!.ticketNumber;
    const modeLabel =
      visitMode.effectiveVisitMode === "PEAK" ? "Peak" : "Off-Peak";

    await prisma.$transaction(async (tx) => {
      await tx.workerQueueEntry.updateMany({
        where: { id: { in: toCall.map((e) => e.id) } },
        data: { status: "CALLED", calledAt: now },
      });

      if (cfg) {
        await tx.rideOperationalConfig.update({
          where: { id: input.attractionId },
          data: { activeBatchCode: firstCode },
        });
      }

      await tx.workerActivityLog.create({
        data: {
          attractionId: input.attractionId,
          staffAccountId: input.staffAccountId ?? null,
          category: "BATCH_EVENT",
          referenceCode: firstCode,
          summary: `Memanggil ${toCall.length} antrean (${pickedPeople} org, mode ${modeLabel})`,
          statusBadge: "CALLED",
        },
      });
    });

    return {
      advanced: true,
      message: `Memanggil ${toCall.length} antrean (${pickedPeople} org, mode ${modeLabel}).`,
      activeBatchCode: firstCode,
    };
  }

  const targets = await prisma.workerQueueEntry.findMany({
    where: {
      attractionId: input.attractionId,
      status: "CALLED",
      ...(input.entryId ? { id: input.entryId } : {}),
    },
    orderBy: { createdAt: "asc" },
  });

  if (targets.length === 0) {
    return {
      advanced: false,
      message:
        input.action === "MISSED"
          ? "Tidak ada antrean berstatus CALLED untuk ditandai Missed."
          : "Tidak ada antrean berstatus CALLED untuk diselesaikan.",
      activeBatchCode: currentCode,
    };
  }

  const nextStatus = input.action === "MISSED" ? "MISSED" : "COMPLETED";
  const ticketIds = targets
    .map((t) => t.visitorTicketId)
    .filter((id): id is string => Boolean(id));

  await prisma.$transaction(async (tx) => {
    await tx.workerQueueEntry.updateMany({
      where: { id: { in: targets.map((t) => t.id) } },
      data: { status: nextStatus, completedAt: now },
    });

    if (input.action === "MISSED" && ticketIds.length > 0) {
      await tx.visitorTicket.updateMany({
        where: {
          id: { in: ticketIds },
          queueStatus: { not: "used" },
        },
        data: {
          queueStatus: "not_joined",
          joinedQueueAt: "",
        },
      });
    }

    for (const entry of targets) {
      await tx.workerActivityLog.create({
        data: {
          attractionId: input.attractionId,
          staffAccountId: input.staffAccountId ?? null,
          category: "BATCH_EVENT",
          referenceCode: entry.ticketNumber,
          summary:
            input.action === "MISSED"
              ? `${entry.participantName} (${entry.ticketNumber}) tidak hadir saat dipanggil`
              : `Antrean ${entry.ticketNumber} (${entry.participantName}) diselesaikan`,
          statusBadge: nextStatus,
        },
      });
    }
  });

  return {
    advanced: true,
    message:
      input.action === "MISSED"
        ? `${targets.length} antrean ditandai MISSED (tiket dikembalikan ke belum antre).`
        : `${targets.length} antrean ditandai SELESAI.`,
    activeBatchCode: currentCode,
  };
}

let schedulerHandle: ReturnType<typeof setInterval> | null = null;

/**
 * Starts the automatic system batch progression scheduler for BUKA rides.
 */
export function startQueueBatchScheduler(): void {
  if (schedulerHandle) return;
  const rawSeconds = parseInt(
    process.env.QUEUE_BATCH_INTERVAL_SECONDS || "90",
    10
  );
  if (!Number.isFinite(rawSeconds) || rawSeconds <= 0) return;

  schedulerHandle = setInterval(() => {
    void (async () => {
      try {
        const openRides = await prisma.rideOperationalConfig.findMany({
          where: { operationalStatus: "BUKA" },
        });
        for (const r of openRides) {
          if (
            r.id === "sqp-express" ||
            r.id === "adventure-ropes" ||
            r.id === "wall-climbing"
          ) {
            const hasQueued = await prisma.workerQueueEntry.count({
              where: { attractionId: r.id, status: "QUEUED" },
            });
            if (hasQueued > 0) {
              await advanceRideQueueTurn({ attractionId: r.id });
            }
          }
        }
      } catch (err) {
        console.error("Queue batch scheduler tick failed:", err);
      }
    })();
  }, rawSeconds * 1000);

  schedulerHandle.unref();
}
