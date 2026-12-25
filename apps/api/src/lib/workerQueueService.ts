import { prisma } from "./prisma.js";
import {
  AdventureRopesStationQueueId,
  AdventureRopesSubId,
  AttractionId,
  QueueStationId,
  RideOperationalStatus,
  WorkerQueueEntryRecord,
} from "../data/dbTypes.js";
import {
  RIDE_METADATA,
  ROPES_STATION_QUERY_IDS,
  ROPES_SUB_ACTIVITIES,
  STATION_QUEUE_META,
  computeEligibleRopesCourses,
  formatQueueCodeFromBatch,
  formatShortUsedDateWib,
  formatTimeColonWib,
  getStationQueryFilterIds,
  getWibDateKey,
  parseBatchTicketNumber,
  parseStationQueueId,
  toRopesStationQueueId,
} from "./workerRules.js";
import { resolveEffectiveRideVisitMode } from "./superAdminCatalog.js";
import { sendTurnCalledWebPushToAccounts } from "./webPushService.js";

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
    attractionId: parseStationQueueId(row.attractionId).parentAttractionId,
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

function parseJsonArraySafe(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

export function parseQueueTicketSeq(ticketNumber: string): number {
  const match = ticketNumber.match(/(\d+)$/);
  return match?.[1] ? parseInt(match[1], 10) : Number.MAX_SAFE_INTEGER;
}

/**
 * Deterministic FIFO comparator for active queue entries (index 0 = front/calling, last = back/newest).
 */
export function compareActiveQueueEntries(
  a: {
    id: string;
    status: string;
    ticketNumber: string;
    createdAt: Date;
    calledAt: Date | null;
  },
  b: {
    id: string;
    status: string;
    ticketNumber: string;
    createdAt: Date;
    calledAt: Date | null;
  }
): number {
  const aCalled = a.status === "CALLED" ? 0 : 1;
  const bCalled = b.status === "CALLED" ? 0 : 1;
  if (aCalled !== bCalled) return aCalled - bCalled;
  if (aCalled === 0) {
    const aTime = (a.calledAt ?? a.createdAt).getTime();
    const bTime = (b.calledAt ?? b.createdAt).getTime();
    if (aTime !== bTime) return aTime - bTime;
  }
  const createdDiff = a.createdAt.getTime() - b.createdAt.getTime();
  if (createdDiff !== 0) return createdDiff;
  const aBatch = parseBatchTicketNumber(a.ticketNumber);
  const bBatch = parseBatchTicketNumber(b.ticketNumber);
  if (aBatch && bBatch) {
    if (aBatch.batch !== bBatch.batch) return aBatch.batch - bBatch.batch;
    if (aBatch.seq !== bBatch.seq) return aBatch.seq - bBatch.seq;
  } else {
    const seqDiff =
      parseQueueTicketSeq(a.ticketNumber) - parseQueueTicketSeq(b.ticketNumber);
    if (seqDiff !== 0) return seqDiff;
  }
  return a.id.localeCompare(b.id);
}

export interface DailyStationBatchState {
  dateKey: string; // "YYYY-MM-DD" in WIB
  currentBatch: number; // starts at 1 every new WIB day
  batchSeatsUsed: number;
  batchSeq: number; // resets to 0 on new day and new batch (SQP Express)
}

function parseDailyBatchState(
  raw: string | null | undefined
): DailyStationBatchState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<DailyStationBatchState>;
    if (
      typeof parsed.dateKey === "string" &&
      typeof parsed.currentBatch === "number" &&
      typeof parsed.batchSeatsUsed === "number" &&
      typeof parsed.batchSeq === "number"
    ) {
      return {
        dateKey: parsed.dateKey,
        currentBatch: Math.max(1, Math.floor(parsed.currentBatch)),
        batchSeatsUsed: Math.max(0, Math.floor(parsed.batchSeatsUsed)),
        batchSeq: Math.max(0, Math.floor(parsed.batchSeq)),
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Allocates the next daily queue ticket number atomically inside a Prisma transaction:
 * - SQP Express ("sqp-express"): strict FIFO B{batch}N{seq}, resetting to B1N01 daily (WIB).
 *   If partySize does not fit remaining seats in currentBatch, closes the batch and opens B{n+1}N01.
 * - Adventure Ropes (KR/RC/RG) & Wall Climbing (A): simple {prefix}-{001}, resetting daily (WIB).
 */
export async function allocateNextQueueTicketNumber(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  input: {
    stationId: QueueStationId;
    partySize: number;
    batchCapacity: number;
    now?: Date | undefined;
  }
): Promise<{ ticketNumber: string; batchCode: string }> {
  const now = input.now ?? new Date();
  const todayKey = getWibDateKey(now);
  const stateKey = `__batch-state__:${input.stationId}`;
  const stationMeta = parseStationQueueId(input.stationId);
  const safePartySize = Math.max(1, Math.floor(input.partySize || 1));
  const safeCapacity = Math.max(1, Math.floor(input.batchCapacity || 1));

  const stateRow = await tx.rideOperationalConfig.findUnique({
    where: { id: stateKey },
  });
  let state = parseDailyBatchState(stateRow?.activeBatchCode);

  if (!state || state.dateKey !== todayKey) {
    state = {
      dateKey: todayKey,
      currentBatch: 1,
      batchSeatsUsed: 0,
      batchSeq: 0,
    };
  }

  let ticketNumber: string;
  let batchCode: string;

  if (input.stationId === "sqp-express") {
    if (state.batchSeq > 0 && state.batchSeatsUsed + safePartySize > safeCapacity) {
      state = {
        dateKey: todayKey,
        currentBatch: state.currentBatch + 1,
        batchSeatsUsed: 0,
        batchSeq: 0,
      };
    }
    state.batchSeq += 1;
    state.batchSeatsUsed += safePartySize;
    ticketNumber = formatQueueCodeFromBatch(state.currentBatch, state.batchSeq);
    batchCode = `Batch ${state.currentBatch}`;
  } else {
    state.batchSeq += 1;
    state.batchSeatsUsed += safePartySize;
    const seqStr = String(state.batchSeq).padStart(3, "0");
    ticketNumber = `${stationMeta.batchPrefix}-${seqStr}`;
    batchCode =
      input.stationId === "wall-climbing" ? `Slot ${seqStr}` : `Batch ${seqStr}`;
  }

  await tx.rideOperationalConfig.upsert({
    where: { id: stateKey },
    create: {
      id: stateKey,
      displayName: `Batch State (${input.stationId})`,
      operationalStatus: "BUKA",
      activeBatchCode: JSON.stringify(state),
      nextBatchSeq: state.batchSeq + 1,
    },
    update: {
      activeBatchCode: JSON.stringify(state),
      nextBatchSeq: state.batchSeq + 1,
    },
  });

  return { ticketNumber, batchCode };
}

export interface RopesStationSummary {
  stationId: AdventureRopesStationQueueId;
  label: string;
  prefix: string;
  activeBatchCode: string;
  nextBatchCode: string;
  waitingBatchCount: number;
  calledCount: number;
}

async function markVisitorTicketsCompletedFromQueueEntries(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  entries: ReadonlyArray<{
    id: string;
    attractionId: string;
    visitorTicketId: string | null;
  }>,
  now: Date
): Promise<void> {
  const ticketIds = Array.from(
    new Set(
      entries
        .map((e) => e.visitorTicketId)
        .filter((id): id is string => Boolean(id))
    )
  );
  if (ticketIds.length === 0) return;

  const tickets = await tx.visitorTicket.findMany({
    where: { id: { in: ticketIds } },
  });
  const qrIds = tickets
    .map((t) => t.workerQrTicketId)
    .filter((id): id is string => Boolean(id));
  const qrRows =
    qrIds.length > 0
      ? await tx.workerQrTicket.findMany({
          where: { id: { in: qrIds } },
          select: {
            id: true,
            adultCount: true,
            childCount: true,
            activityName: true,
          },
        })
      : [];
  const qrById = new Map(qrRows.map((q) => [q.id, q]));
  const ticketById = new Map(tickets.map((t) => [t.id, t]));

  for (const entry of entries) {
    if (!entry.visitorTicketId) continue;
    const ticket = ticketById.get(entry.visitorTicketId);
    if (!ticket || ticket.queueStatus === "used") continue;

    if (ticket.attractionId !== "adventure-ropes") {
      await tx.visitorTicket.updateMany({
        where: { id: ticket.id, queueStatus: { not: "used" } },
        data: {
          queueStatus: "used",
          usedDateText: formatShortUsedDateWib(now),
          usedAt: now,
          estimatedBoardingTime: formatTimeColonWib(now),
        },
      });
      ticket.queueStatus = "used";
      continue;
    }

    const subId =
      parseStationQueueId(entry.attractionId).subActivityId ?? "roll-glider";
    const currentCompleted = parseJsonArraySafe(
      ticket.completedSubActivitiesJson
    );
    const nextCompleted = currentCompleted.includes(subId)
      ? currentCompleted
      : [...currentCompleted, subId];
    ticket.completedSubActivitiesJson = JSON.stringify(nextCompleted);

    const qr = ticket.workerQrTicketId
      ? qrById.get(ticket.workerQrTicketId)
      : undefined;
    const adultCount = qr ? qr.adultCount : 1;
    const childCount = qr ? qr.childCount : 0;
    const eligible = computeEligibleRopesCourses({
      adultCount,
      childCount,
      activityName: qr?.activityName,
    });
    const allEligibleDone = eligible.every((id) => nextCompleted.includes(id));

    if (allEligibleDone) {
      await tx.visitorTicket.update({
        where: { id: ticket.id },
        data: {
          completedSubActivitiesJson: JSON.stringify(nextCompleted),
          queueStatus: "used",
          usedDateText: formatShortUsedDateWib(now),
          usedAt: now,
          estimatedBoardingTime: formatTimeColonWib(now),
        },
      });
      await tx.workerQueueEntry.updateMany({
        where: {
          visitorTicketId: ticket.id,
          status: { in: ["QUEUED", "CALLED"] },
        },
        data: { status: "COMPLETED", completedAt: now },
      });
      ticket.queueStatus = "used";
    } else {
      const remainingActiveCount = await tx.workerQueueEntry.count({
        where: {
          visitorTicketId: ticket.id,
          status: { in: ["QUEUED", "CALLED"] },
        },
      });
      await tx.visitorTicket.update({
        where: { id: ticket.id },
        data: {
          completedSubActivitiesJson: JSON.stringify(nextCompleted),
          queueStatus: remainingActiveCount > 0 ? "in_queue" : "not_joined",
        },
      });
    }
  }
}

async function notifyCalledEntriesPush(
  calledEntries: ReadonlyArray<{
    id: string;
    ticketNumber: string;
    attractionId: string;
    visitorTicketId: string | null;
  }>
): Promise<void> {
  const ticketIds = Array.from(
    new Set(
      calledEntries
        .map((e) => e.visitorTicketId)
        .filter((id): id is string => Boolean(id))
    )
  );
  if (ticketIds.length === 0) return;

  try {
    const tickets = await prisma.visitorTicket.findMany({
      where: { id: { in: ticketIds } },
      select: { id: true, accountId: true, attractionName: true },
    });
    const byId = new Map(tickets.map((t) => [t.id, t]));
    const notifs: Array<{
      accountId: string;
      title: string;
      body: string;
      tag: string;
      url: string;
    }> = [];

    for (const entry of calledEntries) {
      if (!entry.visitorTicketId) continue;
      const tkt = byId.get(entry.visitorTicketId);
      if (!tkt) continue;
      const stationMeta = parseStationQueueId(entry.attractionId);
      const label =
        stationMeta.parentAttractionId === "adventure-ropes"
          ? stationMeta.displayName
          : tkt.attractionName;
      notifs.push({
        accountId: tkt.accountId,
        title: `Giliran Anda Dipanggil — ${label}`,
        body: `Tiket ${entry.ticketNumber} dipanggil. Silakan menuju pintu masuk wahana sekarang.`,
        tag: `sqp-call-${entry.id}`,
        url: `/?view=ticket-queue&ticket=${encodeURIComponent(tkt.id)}`,
      });
    }

    if (notifs.length > 0) {
      void sendTurnCalledWebPushToAccounts(notifs);
    }
  } catch {
    // Non-fatal push lookup failure
  }
}

export async function getRideQueueSnapshot(
  attractionId: AttractionId,
  subActivityId?: AdventureRopesSubId | undefined
): Promise<{
  operationalStatus: RideOperationalStatus;
  activeBatchCode: string;
  nextBatchCode: string;
  waitingBatchCount: number;
  calledCount: number;
  entries: WorkerQueueEntryRecord[];
  stationId?: QueueStationId | undefined;
  ropesStations?: Record<AdventureRopesSubId, RopesStationSummary> | undefined;
}> {
  const isRopes = attractionId === "adventure-ropes";
  const activeSub: AdventureRopesSubId = isRopes
    ? (subActivityId ?? "roll-glider")
    : "roll-glider";
  const activeStationId: QueueStationId = isRopes
    ? toRopesStationQueueId(activeSub)
    : attractionId;

  const [config, stationConfigs, rows] = await Promise.all([
    prisma.rideOperationalConfig.findUnique({ where: { id: attractionId } }),
    isRopes
      ? prisma.rideOperationalConfig.findMany({
          where: {
            id: { in: ROPES_SUB_ACTIVITIES.map((s) => toRopesStationQueueId(s)) },
          },
        })
      : Promise.resolve([]),
    prisma.workerQueueEntry.findMany({
      where: {
        attractionId: isRopes
          ? { in: [...ROPES_STATION_QUERY_IDS] }
          : attractionId,
        status: { in: ["CALLED", "QUEUED"] },
      },
      orderBy: [{ createdAt: "asc" }],
    }),
  ]);

  const opStatus: RideOperationalStatus =
    config?.operationalStatus === "JEDA" ||
    config?.operationalStatus === "TUTUP"
      ? config.operationalStatus
      : "BUKA";

  if (!isRopes) {
    const activeRows = rows.slice().sort(compareActiveQueueEntries);
    const calledRow = activeRows.find((r) => r.status === "CALLED");
    const nextQueuedRow = activeRows.find((r) => r.status === "QUEUED");
    const waitingCount = activeRows.filter((r) => r.status === "QUEUED").length;
    const prefix = RIDE_METADATA[attractionId].batchPrefix;
    const fallbackCode =
      attractionId === "sqp-express" ? "B1N01" : `${prefix}-001`;
    const activeBatchCode =
      calledRow?.ticketNumber || config?.activeBatchCode || fallbackCode;
    const nextBatchCode = nextQueuedRow?.ticketNumber || "-";

    return {
      operationalStatus: opStatus,
      activeBatchCode,
      nextBatchCode,
      waitingBatchCount: waitingCount,
      calledCount: activeRows.filter((r) => r.status === "CALLED").length,
      entries: activeRows.map(mapQueueEntry),
      stationId: activeStationId,
    };
  }

  const stationCfgById = new Map(stationConfigs.map((c) => [c.id, c]));
  const rowsBySub: Record<AdventureRopesSubId, typeof rows> = {
    "kiddy-rope": [],
    "rope-course": [],
    "roll-glider": [],
  };

  for (const row of rows) {
    const sub = parseStationQueueId(row.attractionId).subActivityId ?? "roll-glider";
    rowsBySub[sub].push(row);
  }

  const buildSummary = (sub: AdventureRopesSubId): RopesStationSummary => {
    const stId = toRopesStationQueueId(sub);
    const stMeta = STATION_QUEUE_META[stId];
    const sorted = rowsBySub[sub].slice().sort(compareActiveQueueEntries);
    const calledRow = sorted.find((r) => r.status === "CALLED");
    const nextQueuedRow = sorted.find((r) => r.status === "QUEUED");
    const stCfg = stationCfgById.get(stId);
    return {
      stationId: stId,
      label: stMeta.shortLabel,
      prefix: stMeta.batchPrefix,
      activeBatchCode:
        calledRow?.ticketNumber || stCfg?.activeBatchCode || `${stMeta.batchPrefix}-001`,
      nextBatchCode: nextQueuedRow?.ticketNumber || "-",
      waitingBatchCount: sorted.filter((r) => r.status === "QUEUED").length,
      calledCount: sorted.filter((r) => r.status === "CALLED").length,
    };
  };

  const ropesStations: Record<AdventureRopesSubId, RopesStationSummary> = {
    "kiddy-rope": buildSummary("kiddy-rope"),
    "rope-course": buildSummary("rope-course"),
    "roll-glider": buildSummary("roll-glider"),
  };

  const activeSummary = ropesStations[activeSub];
  const activeRows = rowsBySub[activeSub].slice().sort(compareActiveQueueEntries);

  return {
    operationalStatus: opStatus,
    activeBatchCode: activeSummary.activeBatchCode,
    nextBatchCode: activeSummary.nextBatchCode,
    waitingBatchCount: activeSummary.waitingBatchCount,
    calledCount: activeSummary.calledCount,
    entries: activeRows.map(mapQueueEntry),
    stationId: activeStationId,
    ropesStations,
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
 * and promotes the next QUEUED entry to CALLED.
 */
export async function advanceRideQueueTurn(input: {
  attractionId: AttractionId;
  subActivityId?: AdventureRopesSubId | undefined;
  outcome?: "COMPLETED" | "MISSED";
  staffAccountId?: string;
}): Promise<{
  advanced: boolean;
  message: string;
  activeBatchCode: string;
}> {
  const outcome = input.outcome === "MISSED" ? "MISSED" : "COMPLETED";
  const now = new Date();
  const filterIds = getStationQueryFilterIds(
    input.attractionId,
    input.subActivityId
  );
  const cfgId =
    input.attractionId === "adventure-ropes"
      ? toRopesStationQueueId(input.subActivityId ?? "roll-glider")
      : input.attractionId;

  const [calledRows, queuedRows] = await Promise.all([
    prisma.workerQueueEntry.findMany({
      where: { attractionId: { in: filterIds }, status: "CALLED" },
      orderBy: { createdAt: "asc" },
    }),
    prisma.workerQueueEntry.findMany({
      where: { attractionId: { in: filterIds }, status: "QUEUED" },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const called = calledRows.slice().sort(compareActiveQueueEntries)[0];
  const nextQueued = queuedRows.slice().sort(compareActiveQueueEntries)[0];

  if (!called && !nextQueued) {
    const cfg = await prisma.rideOperationalConfig.findUnique({
      where: { id: cfgId },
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

      if (outcome === "COMPLETED") {
        await markVisitorTicketsCompletedFromQueueEntries(tx, [called], now);
      } else if (outcome === "MISSED" && called.visitorTicketId) {
        const remainingActive = await tx.workerQueueEntry.count({
          where: {
            visitorTicketId: called.visitorTicketId,
            status: { in: ["QUEUED", "CALLED"] },
          },
        });
        if (remainingActive === 0) {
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
      const meta = parseStationQueueId(cfgId);
      await tx.rideOperationalConfig.upsert({
        where: { id: cfgId },
        update: { activeBatchCode: nextQueued.ticketNumber },
        create: {
          id: cfgId,
          displayName: meta.displayName,
          operationalStatus: "BUKA",
          activeBatchCode: nextQueued.ticketNumber,
          nextBatchSeq: 14,
        },
      });
    } else if (called) {
      newActiveCode = called.ticketNumber;
    }
  });

  if (nextQueued) {
    void notifyCalledEntriesPush([nextQueued]);
  }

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
 * - CALL: batch-calls QUEUED entries up to the ride's active visit-mode capacity + sends Web Push
 * - MISSED: marks CALLED entry/entries MISSED and resets linked VisitorTickets if no other sub-queue is active
 * - COMPLETE: marks CALLED entry/entries COMPLETED and automatically marks linked VisitorTicket/sub-course Redeemed
 */
export async function performRideQueueAction(input: {
  attractionId: AttractionId;
  subActivityId?: AdventureRopesSubId | undefined;
  action: QueueActionType;
  entryId?: string | undefined;
  staffAccountId?: string | undefined;
}): Promise<{
  advanced: boolean;
  message: string;
  activeBatchCode: string;
}> {
  const now = new Date();
  const filterIds = getStationQueryFilterIds(
    input.attractionId,
    input.subActivityId
  );
  const cfgId =
    input.attractionId === "adventure-ropes"
      ? toRopesStationQueueId(input.subActivityId ?? "roll-glider")
      : input.attractionId;
  const stationMeta = parseStationQueueId(cfgId);

  const cfg = await prisma.rideOperationalConfig.findUnique({
    where: { id: cfgId },
  });
  const currentCode = cfg?.activeBatchCode || "-";

  if (input.action === "CALL") {
    const [visitMode, calledRows, queuedRows] = await Promise.all([
      resolveEffectiveRideVisitMode(input.attractionId),
      prisma.workerQueueEntry.findMany({
        where: { attractionId: { in: filterIds }, status: "CALLED" },
        orderBy: { createdAt: "asc" },
      }),
      prisma.workerQueueEntry.findMany({
        where: { attractionId: { in: filterIds }, status: "QUEUED" },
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

    const orderedQueuedRows = queuedRows.slice().sort(compareActiveQueueEntries);
    const toCall: typeof orderedQueuedRows = [];
    let pickedPeople = 0;
    for (const entry of orderedQueuedRows) {
      const size = Math.max(1, entry.partySize || 1);
      if (pickedPeople + size <= remaining) {
        toCall.push(entry);
        pickedPeople += size;
      } else if (calledRows.length === 0 && toCall.length === 0) {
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

      await tx.rideOperationalConfig.upsert({
        where: { id: cfgId },
        update: { activeBatchCode: firstCode },
        create: {
          id: cfgId,
          displayName: stationMeta.displayName,
          operationalStatus: "BUKA",
          activeBatchCode: firstCode,
          nextBatchSeq: 14,
        },
      });

      await tx.workerActivityLog.create({
        data: {
          attractionId: input.attractionId,
          staffAccountId: input.staffAccountId ?? null,
          category: "BATCH_EVENT",
          referenceCode: firstCode,
          summary: `Memanggil ${toCall.length} antrean ${stationMeta.shortLabel} (${pickedPeople} org, mode ${modeLabel})`,
          statusBadge: "CALLED",
        },
      });
    });

    void notifyCalledEntriesPush(toCall);

    return {
      advanced: true,
      message: `Memanggil ${toCall.length} antrean ${stationMeta.shortLabel} (${pickedPeople} org, mode ${modeLabel}).`,
      activeBatchCode: firstCode,
    };
  }

  const targets = await prisma.workerQueueEntry.findMany({
    where: {
      attractionId: { in: filterIds },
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
  const ticketIds = Array.from(
    new Set(
      targets
        .map((t) => t.visitorTicketId)
        .filter((id): id is string => Boolean(id))
    )
  );

  await prisma.$transaction(async (tx) => {
    await tx.workerQueueEntry.updateMany({
      where: { id: { in: targets.map((t) => t.id) } },
      data: { status: nextStatus, completedAt: now },
    });

    if (input.action === "COMPLETE") {
      await markVisitorTicketsCompletedFromQueueEntries(tx, targets, now);
    } else if (input.action === "MISSED" && ticketIds.length > 0) {
      for (const tid of ticketIds) {
        const remainingActive = await tx.workerQueueEntry.count({
          where: {
            visitorTicketId: tid,
            status: { in: ["QUEUED", "CALLED"] },
          },
        });
        if (remainingActive === 0) {
          await tx.visitorTicket.updateMany({
            where: { id: tid, queueStatus: { not: "used" } },
            data: { queueStatus: "not_joined", joinedQueueAt: "" },
          });
        }
      }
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
              : `Antrean ${entry.ticketNumber} (${entry.participantName}) diselesaikan & tiket otomatis Redeemed`,
          statusBadge: nextStatus,
        },
      });
    }
  });

  return {
    advanced: true,
    message:
      input.action === "MISSED"
        ? `${targets.length} antrean ditandai MISSED.`
        : `${targets.length} antrean ditandai SELESAI (tiket pengunjung otomatis Redeemed).`,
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
          if (r.id === "sqp-express" || r.id === "wall-climbing") {
            const hasQueued = await prisma.workerQueueEntry.count({
              where: { attractionId: r.id, status: "QUEUED" },
            });
            if (hasQueued > 0) {
              await advanceRideQueueTurn({ attractionId: r.id });
            }
          } else if (r.id === "adventure-ropes") {
            for (const sub of ROPES_SUB_ACTIVITIES) {
              const filterIds = getStationQueryFilterIds("adventure-ropes", sub);
              const hasQueued = await prisma.workerQueueEntry.count({
                where: { attractionId: { in: filterIds }, status: "QUEUED" },
              });
              if (hasQueued > 0) {
                await advanceRideQueueTurn({
                  attractionId: "adventure-ropes",
                  subActivityId: sub,
                });
              }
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

