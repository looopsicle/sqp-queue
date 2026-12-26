import { Router, Request, Response } from "express";
import authRouter from "./auth.routes.js";
import { prisma } from "../../lib/prisma.js";
import { isAttractionVisible } from "../../lib/featureFlags.js";
import {
  AdminAuthenticatedRequest,
  requireAdminAuth,
} from "../../middleware/requireAdminAuth.js";
import {
  RIDE_METADATA,
  ROPES_STATION_QUERY_IDS,
  formatParkCloseLabelWib,
  getWibDayBoundsUtc,
  getWibParts,
  hashPassword,
  isPastParkCloseWib,
  isQrCapableAttraction,
  isQrExpired,
  isValidAttractionId,
  resolveParticipantCapConfig,
} from "../../lib/workerRules.js";
import {
  AttractionProfileItem,
  GlobalVisitMode,
  VisitMode,
  createCustomAttraction,
  deleteCustomAttraction,
  getAttractionCatalog,
  getParkVisitModeSettings,
  resolveEffectiveRideVisitMode,
  setParkVisitModeSettings,
  upsertAttractionProfile,
} from "../../lib/superAdminCatalog.js";
import {
  ParkTicketingSettings,
  getParkShiftPolicySettings,
  getParkTicketingSettings,
  getParkWeatherSettings,
  setAdventureRopesRainSuspended,
  setParkShiftPolicySettings,
  setTimeBasedTicketingEnabled,
} from "../../lib/parkSettingsService.js";
import {
  addTicketsToAccount,
  createWorkerQrTicket,
  expireStaleWorkerQrs,
  generateWorkerQrPngFile,
  listWorkerQrTicketsWithPng,
} from "../../lib/prismaDbStore.js";
import {
  QueueActionType,
  advanceRideQueueTurn,
  getRideQueueSnapshot,
  performRideQueueAction,
  setRideOperationalStatus,
} from "../../lib/workerQueueService.js";
import {
  AttractionId,
  DbVisitorTicket,
  RideOperationalStatus,
} from "../../data/dbTypes.js";

const router = Router();
const ALL_ATTRACTIONS: AttractionId[] = [
  "sqp-express",
  "adventure-ropes",
  "wall-climbing",
];

const ATTRACTION_META: Record<
  AttractionId,
  { name: string; category: string; location: string; defaultCap: number }
> = {
  "sqp-express": {
    name: "SQP Express",
    category: "Mini Train",
    location: "Area Mini Train",
    defaultCap: 20,
  },
  "adventure-ropes": {
    name: "Adventure Ropes",
    category: "Rope Course",
    location: "Area Adventure",
    defaultCap: 12,
  },
  "wall-climbing": {
    name: "Wall Climbing",
    category: "Climbing",
    location: "Area Wall Climbing",
    defaultCap: 10,
  },
};

router.use("/auth", authRouter);
router.use(requireAdminAuth);

function resolveRequestOrigin(req: Request): string {
  const forwardedHost = req.get("x-forwarded-host");
  const forwardedProto = req.get("x-forwarded-proto") || req.protocol || "http";
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  const host = req.get("host");
  if (
    host &&
    !host.startsWith("localhost:4000") &&
    !host.startsWith("127.0.0.1:4000")
  ) {
    return `${forwardedProto}://${host}`;
  }
  return process.env.FRONTEND_URL || "http://localhost:3000";
}

function escapeCsvCell(raw: unknown): string {
  let str = String(raw ?? "");
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatTicketingPolicy(settings: ParkTicketingSettings) {
  const now = new Date();
  const clockPastParkClose = isPastParkCloseWib(now);
  return {
    timeBasedTicketingEnabled: settings.timeBasedTicketingEnabled,
    clockPastParkClose,
    isPastParkClose:
      settings.timeBasedTicketingEnabled && clockPastParkClose,
    parkCloseTimeWib: formatParkCloseLabelWib(now),
    updatedAt: settings.updatedAt,
  };
}

async function buildAttractionSummary(
  attrId: string,
  origin: string,
  profileOverride?: AttractionProfileItem
) {
  const [
    rideCfg,
    snapshot,
    qrs,
    freePassCount,
    activeStaffCount,
    totalServed,
    totalCancelled,
    totalQueuedAllTime,
  ] = await Promise.all([
    prisma.rideOperationalConfig.findUnique({ where: { id: attrId } }),
    isValidAttractionId(attrId)
      ? getRideQueueSnapshot(attrId)
      : Promise.resolve({
          attractionId: attrId as AttractionId,
          operationalStatus: "BUKA" as RideOperationalStatus,
          activeBatchCode: `${attrId.slice(0, 1).toUpperCase()}1`,
          nextBatchCode: `${attrId.slice(0, 1).toUpperCase()}2`,
          waitingBatchCount: 0,
          calledCount: 0,
          entries: [],
        }),
    isQrCapableAttraction(attrId)
      ? listWorkerQrTicketsWithPng(origin, attrId)
      : Promise.resolve([]),
    attrId === "wall-climbing"
      ? prisma.visitorTicket.count({
          where: { attractionId: "wall-climbing", queueStatus: { not: "used" } },
        })
      : Promise.resolve(0),
    prisma.staffAccount.count({
      where: { assignedAttractionId: attrId, isActive: true },
    }),
    prisma.workerQueueEntry.count({
      where: {
        attractionId:
          attrId === "adventure-ropes"
            ? { in: [...ROPES_STATION_QUERY_IDS] }
            : attrId,
        status: "COMPLETED",
      },
    }),
    prisma.workerQueueEntry.count({
      where: {
        attractionId:
          attrId === "adventure-ropes"
            ? { in: [...ROPES_STATION_QUERY_IDS] }
            : attrId,
        status: "MISSED",
      },
    }),
    prisma.workerQueueEntry.count({
      where: {
        attractionId:
          attrId === "adventure-ropes"
            ? { in: [...ROPES_STATION_QUERY_IDS] }
            : attrId,
      },
    }),
  ]);

  const capCfg = isValidAttractionId(attrId)
    ? resolveParticipantCapConfig(attrId, rideCfg ?? undefined)
    : {
        capMode: "per-ride" as const,
        maxParticipantsCap: rideCfg?.maxParticipantsCap ?? profileOverride?.capacity ?? 100,
      };
  const coreMeta = isValidAttractionId(attrId)
    ? ATTRACTION_META[attrId]
    : undefined;
  const name = profileOverride?.name ?? coreMeta?.name ?? rideCfg?.displayName ?? attrId;
  const category = profileOverride?.category ?? coreMeta?.category ?? "Wahana";
  const location = profileOverride?.location ?? coreMeta?.location ?? "Area Taman";
  const capacity = profileOverride?.capacity ?? rideCfg?.maxParticipantsCap ?? 100;
  const sessionDurationMin = profileOverride?.sessionDurationMin ?? 10;
  const openTime = profileOverride?.openTime ?? "08:00";
  const closeTime = profileOverride?.closeTime ?? "18:00";
  const imageUrl = profileOverride?.imageUrl ?? "/assets/visitor/sqp-express.png";
  const isCore = profileOverride?.isCore ?? isValidAttractionId(attrId);

  const effectiveStatus: RideOperationalStatus = isValidAttractionId(attrId)
    ? snapshot.operationalStatus
    : rideCfg?.operationalStatus === "JEDA" || rideCfg?.operationalStatus === "TUTUP"
      ? rideCfg.operationalStatus
      : "BUKA";

  const waitingCount = snapshot.waitingBatchCount;
  const occupancyPct = capacity > 0 ? Math.min(100, Math.round((waitingCount / capacity) * 100)) : 0;
  const estimatedWaitMinutes = Math.max(
    sessionDurationMin,
    Math.round((Math.max(1, waitingCount) * sessionDurationMin) / Math.max(1, capCfg.maxParticipantsCap || 10))
  );
  const conditionLabel =
    effectiveStatus === "TUTUP"
      ? "Wahana tutup"
      : effectiveStatus === "JEDA"
        ? "Antrean ditahan"
        : occupancyPct >= 80
          ? "Hampir penuh"
          : "Normal";

  const visitModeInfo = await resolveEffectiveRideVisitMode(
    attrId,
    profileOverride
  );

  return {
    id: attrId,
    name,
    category,
    location,
    operationalStatus: effectiveStatus,
    maxParticipantsCap: capCfg.maxParticipantsCap,
    capacity,
    occupancyPct,
    sessionDurationMin,
    openTime,
    closeTime,
    imageUrl,
    isCore,
    visitMode: visitModeInfo.rideVisitMode,
    globalVisitMode: visitModeInfo.globalMode,
    effectiveVisitMode: visitModeInfo.effectiveVisitMode,
    activeBatchCapacity: visitModeInfo.activeBatchCapacity,
    activeBatchDurationMin: visitModeInfo.activeBatchDurationMin,
    peakBatchCapacity: visitModeInfo.peakBatchCapacity,
    peakBatchDurationMin: visitModeInfo.peakBatchDurationMin,
    offPeakBatchCapacity: visitModeInfo.offPeakBatchCapacity,
    offPeakBatchDurationMin: visitModeInfo.offPeakBatchDurationMin,
    capMode: capCfg.capMode,
    activeBatchCode: snapshot.activeBatchCode,
    nextBatchCode: snapshot.nextBatchCode,
    waitingCount,
    calledCount: snapshot.calledCount,
    activeStaffCount,
    estimatedWaitMinutes,
    conditionLabel,
    totalServed,
    totalCancelled,
    totalQueuedAllTime,
    issuedQrCount: qrs.length,
    availableQrCount: qrs.filter((q) => q.status === "AVAILABLE").length,
    claimedQrCount: qrs.filter((q) => q.status === "CLAIMED").length,
    freePassCount,
  };
}

async function buildReportsData(query: Request["query"]) {
  const attrParam =
    typeof query.attractionId === "string" ? query.attractionId.trim() : "all";
  const attractionFilter: AttractionId | undefined = isValidAttractionId(
    attrParam
  )
    ? attrParam
    : undefined;

  const dateRange =
    typeof query.date === "string" ? query.date.trim().toLowerCase() : "today";
  const categoryFilter =
    typeof query.category === "string"
      ? query.category.trim().toUpperCase()
      : "ALL";
  const q = typeof query.q === "string" ? query.q.trim() : "";

  let createdAtFilter: { gte: Date; lt?: Date } | undefined;
  if (dateRange === "today") {
    const bounds = getWibDayBoundsUtc();
    createdAtFilter = { gte: bounds.start, lt: bounds.end };
  } else if (dateRange === "7d") {
    createdAtFilter = {
      gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
    };
  }

  const [logs, incidents, completedTurns, missedTurns, qrIssuedCount, wcIssuedCount, catalog, allQrs, allFreePasses, allQueueEntries] =
    await Promise.all([
      prisma.workerActivityLog.findMany({
        where: {
          ...(attractionFilter ? { attractionId: attractionFilter } : {}),
          ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
          ...(categoryFilter !== "ALL" && categoryFilter !== ""
            ? { category: categoryFilter }
            : {}),
          ...(q
            ? {
                OR: [
                  { referenceCode: { contains: q, mode: "insensitive" } },
                  { summary: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        include: {
          staffAccount: { select: { username: true, fullName: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 250,
      }),
      prisma.workerIncidentReport.findMany({
        where: {
          ...(attractionFilter ? { attractionId: attractionFilter } : {}),
          ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
          ...(q
            ? {
                OR: [
                  { referenceNumber: { contains: q, mode: "insensitive" } },
                  { incidentType: { contains: q, mode: "insensitive" } },
                  { staffNotes: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        include: {
          staffAccount: { select: { username: true, fullName: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 150,
      }),
      prisma.workerQueueEntry.count({
        where: {
          ...(attractionFilter ? { attractionId: attractionFilter } : {}),
          status: "COMPLETED",
          ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
        },
      }),
      prisma.workerQueueEntry.count({
        where: {
          ...(attractionFilter ? { attractionId: attractionFilter } : {}),
          status: "MISSED",
          ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
        },
      }),
      prisma.workerQrTicket.count({
        where: {
          ...(attractionFilter ? { attractionId: attractionFilter } : {}),
          ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
        },
      }),
      !attractionFilter || attractionFilter === "wall-climbing"
        ? prisma.visitorTicket.count({
            where: {
              attractionId: "wall-climbing",
              ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
            },
          })
        : Promise.resolve(0),
      getAttractionCatalog(),
      prisma.workerQrTicket.findMany({
        ...(createdAtFilter ? { where: { createdAt: createdAtFilter } } : {}),
        select: { attractionId: true, status: true },
      }),
      prisma.visitorTicket.findMany({
        where: {
          attractionId: "wall-climbing",
          ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
        },
        select: { attractionId: true, queueStatus: true },
      }),
      prisma.workerQueueEntry.findMany({
        ...(createdAtFilter ? { where: { createdAt: createdAtFilter } } : {}),
        select: { attractionId: true, status: true },
      }),
    ]);

  const breakdownByAttraction = catalog
    .filter((a) => isAttractionVisible(a.id) && (!attractionFilter || a.id === attractionFilter))
    .map((a) => {
      const qrs = allQrs.filter((item) => item.attractionId === a.id);
      const freePasses = allFreePasses.filter((item) => item.attractionId === a.id);
      const qEntries = allQueueEntries.filter((item) => item.attractionId === a.id);
      const created = qrs.length + freePasses.length + (qEntries.length > 0 && qrs.length === 0 && freePasses.length === 0 ? qEntries.length : 0);
      const used =
        qEntries.filter((e) => e.status === "COMPLETED").length +
        freePasses.filter((f) => f.queueStatus === "used").length;
      const cancelled = qEntries.filter((e) => e.status === "MISSED").length;
      return {
        attractionId: a.id,
        attractionName: a.name,
        ticketsCreated: created,
        ticketsUsed: used,
        ticketsCancelled: cancelled,
        avgWaitMinutes: a.sessionDurationMin * 2,
      };
    });

  return {
    summary: {
      ticketsIssued: qrIssuedCount + wcIssuedCount,
      completedTurns,
      missedTurns,
      pendingIncidents: incidents.filter((i) => i.status === "PENDING_SUPERVISOR")
        .length,
      resolvedIncidents: incidents.filter((i) => i.status === "RESOLVED").length,
    },
    breakdownByAttraction,
    logs: logs.map((l) => ({
      id: l.id,
      attractionId: l.attractionId,
      attractionName: isValidAttractionId(l.attractionId)
        ? ATTRACTION_META[l.attractionId].name
        : l.attractionId,
      category: l.category,
      referenceCode: l.referenceCode,
      summary: l.summary,
      statusBadge: l.statusBadge,
      staffUsername: l.staffAccount?.username ?? "system",
      createdAt: l.createdAt.toISOString(),
    })),
    incidents: incidents.map((i) => ({
      id: i.id,
      attractionId: i.attractionId,
      attractionName: isValidAttractionId(i.attractionId)
        ? ATTRACTION_META[i.attractionId].name
        : i.attractionId,
      referenceNumber: i.referenceNumber,
      incidentType: i.incidentType,
      staffNotes: i.staffNotes,
      status: i.status,
      staffUsername: i.staffAccount.username,
      createdAt: i.createdAt.toISOString(),
      resolvedAt: i.resolvedAt ? i.resolvedAt.toISOString() : null,
    })),
  };
}

// 1. Dashboard Overview
router.get("/dashboard", async (req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const origin = resolveRequestOrigin(req);
    const bounds = getWibDayBoundsUtc();
    const now = new Date();
    const fullCatalog = await getAttractionCatalog();
    const catalog = fullCatalog.filter((c) => isAttractionVisible(c.id));

    const [
      attractions,
      qrToday,
      wcToday,
      activeQueueTotal,
      completedToday,
      cancelledToday,
      pendingIncidents,
      activeGuestSessions,
      recentLogs,
      unreadSignOutLogs,
      todayQueueEntries,
      policySettings,
      weatherSettings,
    ] = await Promise.all([
      Promise.all(catalog.map((item) => buildAttractionSummary(item.id, origin, item))),
      prisma.workerQrTicket.count({
        where: { createdAt: { gte: bounds.start, lt: bounds.end } },
      }),
      prisma.visitorTicket.count({
        where: {
          attractionId: "wall-climbing",
          createdAt: { gte: bounds.start, lt: bounds.end },
        },
      }),
      prisma.workerQueueEntry.count({
        where: { status: { in: ["QUEUED", "CALLED"] } },
      }),
      prisma.workerQueueEntry.count({
        where: {
          status: "COMPLETED",
          createdAt: { gte: bounds.start, lt: bounds.end },
        },
      }),
      prisma.workerQueueEntry.count({
        where: {
          status: "MISSED",
          createdAt: { gte: bounds.start, lt: bounds.end },
        },
      }),
      prisma.workerIncidentReport.count({
        where: { status: "PENDING_SUPERVISOR" },
      }),
      prisma.guestSession.count({
        where: { revokedAt: null, expiresAt: { gt: now } },
      }),
      prisma.workerActivityLog.findMany({
        include: { staffAccount: { select: { username: true, fullName: true } } },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      prisma.workerActivityLog.findMany({
        where: {
          category: {
            in: [
              "STAFF_SIGNOUT",
              "STAFF_LOGIN",
              "STAFF_RIDE_SWITCH",
              "STAFF_AUTO_CLOCKOUT",
            ],
          },
          statusBadge: "UNREAD",
        },
        include: { staffAccount: { select: { username: true, fullName: true } } },
        orderBy: { createdAt: "desc" },
        take: 15,
      }),
      prisma.workerQueueEntry.findMany({
        where: { createdAt: { gte: bounds.start, lt: bounds.end } },
        select: { attractionId: true, createdAt: true },
      }),
      getParkTicketingSettings(),
      getParkWeatherSettings(),
    ]);

    const hours = [9, 10, 11, 12, 13, 14, 15, 16, 17];
    const hourlyTrend = hours.map((h) => {
      const inHour = todayQueueEntries.filter(
        (entry) => getWibParts(entry.createdAt).hour === h
      );
      return {
        hour: `${String(h).padStart(2, "0")}.00`,
        sqpExpress: inHour.filter((e) => e.attractionId === "sqp-express").length,
        adventureRopes: inHour.filter((e) =>
          ROPES_STATION_QUERY_IDS.includes(e.attractionId)
        ).length,
        wallClimbing: inHour.filter((e) => e.attractionId === "wall-climbing").length,
        total: inHour.length,
      };
    });

    const avgWaitMinutes =
      attractions.length > 0
        ? Math.round(
            attractions.reduce((sum, a) => sum + a.estimatedWaitMinutes, 0) /
              attractions.length
          )
        : 0;

    const [visitModePolicy, policySettingsFinal] = await Promise.all([
      getParkVisitModeSettings(),
      Promise.resolve(policySettings),
    ]);
    return res.status(200).json({
      stats: {
        ticketsToday: qrToday + wcToday,
        activeQueueTotal,
        completedToday,
        cancelledToday,
        pendingIncidents,
        activeGuestSessions,
        avgWaitMinutes,
        activeAttractionsCount: attractions.filter((a) => a.operationalStatus === "BUKA").length,
        pausedAttractionsCount: attractions.filter((a) => a.operationalStatus === "JEDA").length,
      },
      hourlyTrend,
      hasLiveTrendData: todayQueueEntries.length > 0,
      ticketingPolicy: formatTicketingPolicy(policySettingsFinal),
      weatherPolicy: weatherSettings,
      visitModePolicy,
      attractions,
      unreadSignOutAlerts: unreadSignOutLogs.map((l) => ({
        id: l.id,
        category: l.category,
        staffName: l.staffAccount?.fullName || l.staffAccount?.username || "Petugas",
        staffUsername: l.staffAccount?.username || "petugas",
        attractionId: l.attractionId,
        attractionName:
          fullCatalog.find((c) => c.id === l.attractionId)?.name ??
          (isValidAttractionId(l.attractionId)
            ? ATTRACTION_META[l.attractionId].name
            : l.attractionId),
        summary: l.summary,
        createdAt: l.createdAt.toISOString(),
      })),
      recentActivities: recentLogs.map((l) => ({
        id: l.id,
        attractionId: l.attractionId,
        attractionName:
          fullCatalog.find((c) => c.id === l.attractionId)?.name ??
          (isValidAttractionId(l.attractionId)
            ? ATTRACTION_META[l.attractionId].name
            : l.attractionId),
        category: l.category,
        referenceCode: l.referenceCode,
        summary: l.summary,
        statusBadge: l.statusBadge,
        staffUsername: l.staffAccount?.fullName || l.staffAccount?.username || "system",
        createdAt: l.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("GET /api/admin/dashboard failed:", err);
    return res.status(500).json({ error: "Gagal memuat dashboard admin." });
  }
});

// 2. All Attractions & Attraction CRUD + Single Attraction Detail
router.get("/attractions", async (req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const origin = resolveRequestOrigin(req);
    const catalog = (await getAttractionCatalog()).filter((item) =>
      isAttractionVisible(item.id)
    );
    const attractions = await Promise.all(
      catalog.map((item) => buildAttractionSummary(item.id, origin, item))
    );
    return res.status(200).json({ attractions });
  } catch (err) {
    console.error("GET /api/admin/attractions failed:", err);
    return res.status(500).json({ error: "Gagal memuat daftar atraksi." });
  }
});

router.post("/attractions", async (req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const admin = req.admin!;
    const body = (req.body ?? {}) as {
      name?: string;
      category?: string;
      location?: string;
      capacity?: number;
      sessionDurationMin?: number;
      openTime?: string;
      closeTime?: string;
      imageUrl?: string;
      operationalStatus?: "BUKA" | "JEDA" | "TUTUP";
    };

    const name = (body.name || "").trim();
    const category = (body.category || "").trim();
    const capacity = Number(body.capacity ?? 100);
    const sessionDurationMin = Number(body.sessionDurationMin ?? 10);

    if (!name || !category || !Number.isFinite(capacity) || capacity <= 0) {
      return res.status(400).json({
        error: "Nama wahana, jenis wahana, dan kapasitas antrean wajib diisi.",
      });
    }

    const created = await createCustomAttraction(
      {
        name,
        category,
        location: body.location,
        capacity,
        sessionDurationMin: Number.isFinite(sessionDurationMin) && sessionDurationMin > 0 ? sessionDurationMin : 10,
        openTime: body.openTime || "08:00",
        closeTime: body.closeTime || "18:00",
        imageUrl: body.imageUrl,
        operationalStatus: body.operationalStatus ?? "BUKA",
      },
      admin.id
    );

    await prisma.workerActivityLog.create({
      data: {
        attractionId: created.id,
        staffAccountId: admin.id,
        category: "QUEUE_STATUS",
        referenceCode: created.id,
        summary: `Superadmin menambahkan wahana baru "${created.name}" (${created.category}, kapasitas ${created.capacity})`,
        statusBadge: "CREATED",
      },
    });

    const summary = await buildAttractionSummary(created.id, resolveRequestOrigin(req), created);
    return res.status(201).json({ attraction: summary });
  } catch (err) {
    console.error("POST /api/admin/attractions failed:", err);
    return res.status(500).json({ error: "Gagal menambahkan wahana baru." });
  }
});

router.patch(
  "/attractions/:attractionId/profile",
  async (req: AdminAuthenticatedRequest, res: Response) => {
    try {
      const admin = req.admin!;
      const attractionId = String(req.params.attractionId || "").trim();
      const body = (req.body ?? {}) as {
        name?: string;
        category?: string;
        location?: string;
        capacity?: number;
        sessionDurationMin?: number;
        openTime?: string;
        closeTime?: string;
        imageUrl?: string;
        operationalStatus?: "BUKA" | "JEDA" | "TUTUP";
      };

      const updated = await upsertAttractionProfile(
        attractionId,
        {
          name: body.name,
          category: body.category,
          location: body.location,
          capacity: body.capacity !== undefined ? Number(body.capacity) : undefined,
          sessionDurationMin:
            body.sessionDurationMin !== undefined
              ? Number(body.sessionDurationMin)
              : undefined,
          openTime: body.openTime,
          closeTime: body.closeTime,
          imageUrl: body.imageUrl,
          operationalStatus: body.operationalStatus,
        },
        admin.id
      );

      if (!updated) {
        return res.status(404).json({ error: "Wahana tidak ditemukan." });
      }

      await prisma.workerActivityLog.create({
        data: {
          attractionId: updated.id,
          staffAccountId: admin.id,
          category: "QUEUE_STATUS",
          referenceCode: updated.id,
          summary: `Superadmin memperbarui konfigurasi wahana "${updated.name}" (kapasitas ${updated.capacity}, ${updated.openTime}–${updated.closeTime})`,
          statusBadge: "UPDATED",
        },
      });

      const summary = await buildAttractionSummary(updated.id, resolveRequestOrigin(req), updated);
      return res.status(200).json({ attraction: summary });
    } catch (err) {
      console.error("PATCH /api/admin/attractions/:attractionId/profile failed:", err);
      return res.status(500).json({ error: "Gagal memperbarui data wahana." });
    }
  }
);

router.delete(
  "/attractions/:attractionId",
  async (req: AdminAuthenticatedRequest, res: Response) => {
    try {
      const admin = req.admin!;
      const attractionId = String(req.params.attractionId || "").trim();
      const result = await deleteCustomAttraction(attractionId, admin.id);

      if (result.status === "CORE_PROTECTED") {
        return res.status(403).json({
          error:
            "Wahana inti (SQP Express, Adventure Ropes, Wall Climbing) tidak dapat dihapus.",
        });
      }
      if (result.status === "NOT_FOUND") {
        return res.status(404).json({ error: "Wahana tidak ditemukan." });
      }

      await prisma.workerActivityLog.create({
        data: {
          attractionId,
          staffAccountId: admin.id,
          category: "QUEUE_STATUS",
          referenceCode: attractionId,
          summary: `Superadmin menghapus wahana "${result.deleted.name}"`,
          statusBadge: "DELETED",
        },
      });

      return res.status(200).json({ ok: true, deletedId: attractionId });
    } catch (err) {
      console.error("DELETE /api/admin/attractions/:attractionId failed:", err);
      return res.status(500).json({ error: "Gagal menghapus wahana." });
    }
  }
);

router.get(
  "/attractions/:attractionId",
  async (req: AdminAuthenticatedRequest, res: Response) => {
    try {
      const rawId = String(req.params.attractionId || "");
      if (!isValidAttractionId(rawId)) {
        return res.status(404).json({ error: "Atraksi tidak ditemukan." });
      }
      const origin = resolveRequestOrigin(req);
      const [attraction, snapshot, recentQrs, incidents, activityLogs] =
        await Promise.all([
          buildAttractionSummary(rawId, origin),
          getRideQueueSnapshot(rawId),
          isQrCapableAttraction(rawId)
            ? listWorkerQrTicketsWithPng(origin, rawId)
            : Promise.resolve([]),
          prisma.workerIncidentReport.findMany({
            where: { attractionId: rawId },
            include: { staffAccount: { select: { username: true } } },
            orderBy: { createdAt: "desc" },
            take: 30,
          }),
          prisma.workerActivityLog.findMany({
            where: { attractionId: rawId },
            include: { staffAccount: { select: { username: true } } },
            orderBy: { createdAt: "desc" },
            take: 40,
          }),
        ]);

      return res.status(200).json({
        attraction,
        queueEntries: snapshot.entries,
        recentQrs: recentQrs.slice(0, 25),
        incidents: incidents.map((i) => ({
          id: i.id,
          attractionId: i.attractionId,
          referenceNumber: i.referenceNumber,
          incidentType: i.incidentType,
          staffNotes: i.staffNotes,
          status: i.status,
          staffUsername: i.staffAccount.username,
          createdAt: i.createdAt.toISOString(),
          resolvedAt: i.resolvedAt ? i.resolvedAt.toISOString() : null,
        })),
        activityLogs: activityLogs.map((l) => ({
          id: l.id,
          category: l.category,
          referenceCode: l.referenceCode,
          summary: l.summary,
          statusBadge: l.statusBadge,
          staffUsername: l.staffAccount?.username ?? "system",
          createdAt: l.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      console.error("GET /api/admin/attractions/:attractionId failed:", err);
      return res.status(500).json({ error: "Gagal memuat detail atraksi." });
    }
  }
);

router.patch(
  "/attractions/:attractionId/config",
  async (req: AdminAuthenticatedRequest, res: Response) => {
    try {
      const rawId = String(req.params.attractionId || "").trim();
      const admin = req.admin!;
      const body = (req.body ?? {}) as {
        operationalStatus?: string;
        maxParticipantsCap?: number;
        visitMode?: VisitMode;
        peakBatchCapacity?: number;
        peakBatchDurationMin?: number;
        offPeakBatchCapacity?: number;
        offPeakBatchDurationMin?: number;
      };

      const visitModeUpdate =
        body.visitMode === "PEAK" || body.visitMode === "OFF_PEAK"
          ? body.visitMode
          : undefined;
      const peakCapUpdate =
        body.peakBatchCapacity !== undefined
          ? Math.min(200, Math.max(1, Math.round(Number(body.peakBatchCapacity))))
          : undefined;
      const peakDurUpdate =
        body.peakBatchDurationMin !== undefined
          ? Math.min(240, Math.max(1, Math.round(Number(body.peakBatchDurationMin))))
          : undefined;
      const offPeakCapUpdate =
        body.offPeakBatchCapacity !== undefined
          ? Math.min(5000, Math.max(1, Math.round(Number(body.offPeakBatchCapacity))))
          : undefined;
      const offPeakDurUpdate =
        body.offPeakBatchDurationMin !== undefined
          ? Math.min(240, Math.max(1, Math.round(Number(body.offPeakBatchDurationMin))))
          : undefined;

      if (!isValidAttractionId(rawId)) {
        const catalog = await getAttractionCatalog();
        const found = catalog.find((c) => c.id === rawId);
        if (!found) {
          return res.status(404).json({ error: "Atraksi tidak ditemukan." });
        }

        let nextStatus: RideOperationalStatus | undefined;
        if (body.operationalStatus !== undefined) {
          if (
            body.operationalStatus !== "BUKA" &&
            body.operationalStatus !== "JEDA" &&
            body.operationalStatus !== "TUTUP"
          ) {
            return res
              .status(400)
              .json({ error: "Status harus BUKA, JEDA, atau TUTUP." });
          }
          nextStatus = body.operationalStatus;
        }

        const nextCap =
          typeof body.maxParticipantsCap === "number" &&
          Number.isFinite(body.maxParticipantsCap) &&
          body.maxParticipantsCap > 0
            ? Math.round(body.maxParticipantsCap)
            : offPeakCapUpdate;

        const updatedProfile = await upsertAttractionProfile(
          rawId,
          {
            operationalStatus: nextStatus,
            capacity: nextCap,
            sessionDurationMin: offPeakDurUpdate,
            visitMode: visitModeUpdate,
            peakBatchCapacity: peakCapUpdate,
            peakBatchDurationMin: peakDurUpdate,
          },
          admin.id
        );

        await prisma.workerActivityLog.create({
          data: {
            attractionId: rawId,
            staffAccountId: admin.id,
            category: "QUEUE_STATUS",
            referenceCode: rawId,
            summary: `Superadmin memperbarui status/kapasitas wahana "${found.name}"`,
            statusBadge: nextStatus ?? "UPDATED",
          },
        });

        const attraction = await buildAttractionSummary(
          rawId,
          resolveRequestOrigin(req),
          updatedProfile ?? found
        );
        return res.status(200).json({ attraction });
      }

      if (body.operationalStatus !== undefined) {
        const nextStatus: RideOperationalStatus | null =
          body.operationalStatus === "BUKA" ||
          body.operationalStatus === "JEDA" ||
          body.operationalStatus === "TUTUP"
            ? body.operationalStatus
            : null;
        if (!nextStatus) {
          return res
            .status(400)
            .json({ error: "Status harus BUKA, JEDA, atau TUTUP." });
        }
        await setRideOperationalStatus({
          attractionId: rawId,
          status: nextStatus,
          staffAccountId: admin.id,
        });
      }

      if (body.maxParticipantsCap !== undefined) {
        const parsedCap = Math.floor(Number(body.maxParticipantsCap));
        if (!Number.isFinite(parsedCap) || parsedCap < 1 || parsedCap > 200) {
          return res
            .status(400)
            .json({ error: "Kapasitas per sesi harus antara 1 dan 200." });
        }
        const meta = RIDE_METADATA[rawId];
        await prisma.$transaction(async (tx) => {
          await tx.rideOperationalConfig.upsert({
            where: { id: rawId },
            update: {
              maxParticipantsCap: parsedCap,
              capModeOverride: "CUSTOM",
              updatedByStaffId: admin.id,
            },
            create: {
              id: rawId,
              displayName: meta.displayName,
              operationalStatus: "BUKA",
              activeBatchCode: `${meta.batchPrefix}-012`,
              maxParticipantsCap: parsedCap,
              capModeOverride: "CUSTOM",
              updatedByStaffId: admin.id,
            },
          });

          await tx.workerActivityLog.create({
            data: {
              attractionId: rawId,
              staffAccountId: admin.id,
              category: "QUEUE_STATUS",
              referenceCode: meta.batchPrefix,
              summary: `Admin mengubah kapasitas ${meta.displayName} menjadi ${parsedCap} peserta/sesi`,
              statusBadge: "CAP_UPDATED",
            },
          });
        });
      }

      if (
        visitModeUpdate !== undefined ||
        peakCapUpdate !== undefined ||
        peakDurUpdate !== undefined ||
        offPeakCapUpdate !== undefined ||
        offPeakDurUpdate !== undefined
      ) {
        await upsertAttractionProfile(
          rawId,
          {
            visitMode: visitModeUpdate,
            peakBatchCapacity: peakCapUpdate,
            peakBatchDurationMin: peakDurUpdate,
            capacity: offPeakCapUpdate,
            sessionDurationMin: offPeakDurUpdate,
          },
          admin.id
        );
        await prisma.workerActivityLog.create({
          data: {
            attractionId: rawId,
            staffAccountId: admin.id,
            category: "QUEUE_STATUS",
            referenceCode: rawId,
            summary: `Superadmin memperbarui Mode Kunjungan ${RIDE_METADATA[rawId].displayName} (${visitModeUpdate ?? "updated"})`,
            statusBadge: visitModeUpdate ?? "VISIT_MODE",
          },
        });
      }

      const attraction = await buildAttractionSummary(
        rawId,
        resolveRequestOrigin(req)
      );
      return res.status(200).json({ ok: true, attraction });
    } catch (err) {
      console.error("PATCH /api/admin/attractions/:id/config failed:", err);
      return res
        .status(500)
        .json({ error: "Gagal menyimpan konfigurasi atraksi." });
    }
  }
);

router.post(
  "/attractions/:attractionId/queue/advance",
  async (req: AdminAuthenticatedRequest, res: Response) => {
    try {
      const rawId = String(req.params.attractionId || "").trim();
      const catalog = await getAttractionCatalog();
      const known = isValidAttractionId(rawId) || catalog.some((c) => c.id === rawId);
      if (!known) {
        return res.status(404).json({ error: "Atraksi tidak ditemukan." });
      }
      const body = (req.body ?? {}) as {
        action?: QueueActionType;
        entryId?: string;
        outcome?: "COMPLETED" | "MISSED";
      };
      const advanceResult =
        body.action === "CALL" ||
        body.action === "MISSED" ||
        body.action === "COMPLETE"
          ? await performRideQueueAction({
              attractionId: (isValidAttractionId(rawId)
                ? rawId
                : "sqp-express") as Parameters<typeof performRideQueueAction>[0]["attractionId"],
              action: body.action,
              entryId: body.entryId,
              staffAccountId: req.admin!.id,
            })
          : await advanceRideQueueTurn({
              attractionId: rawId as Parameters<typeof advanceRideQueueTurn>[0]["attractionId"],
              outcome: body.outcome === "MISSED" ? "MISSED" : "COMPLETED",
              staffAccountId: req.admin!.id,
            });
      const snapshot = await getRideQueueSnapshot(
        rawId as Parameters<typeof getRideQueueSnapshot>[0]
      );
      return res.status(200).json({ advanceResult, snapshot });
    } catch (err) {
      console.error("POST /api/admin/attractions/:id/queue/advance failed:", err);
      return res.status(500).json({ error: "Gagal memajukan antrean." });
    }
  }
);

router.patch(
  "/settings/visit-mode",
  async (req: AdminAuthenticatedRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as { globalMode?: string };
      if (
        body.globalMode !== "PER_RIDE" &&
        body.globalMode !== "PEAK" &&
        body.globalMode !== "OFF_PEAK"
      ) {
        return res.status(400).json({
          error: "globalMode harus PER_RIDE, PEAK, atau OFF_PEAK.",
        });
      }
      const visitModePolicy = await setParkVisitModeSettings(
        { globalMode: body.globalMode as GlobalVisitMode },
        req.admin!.id
      );
      await prisma.workerActivityLog.create({
        data: {
          attractionId: "sqp-express",
          staffAccountId: req.admin!.id,
          category: "QUEUE_STATUS",
          referenceCode: "VISIT_MODE",
          summary: `Superadmin mengubah Mode Kunjungan Global menjadi ${body.globalMode}`,
          statusBadge: body.globalMode,
        },
      });
      return res.status(200).json({ ok: true, visitModePolicy });
    } catch (err) {
      console.error("PATCH /api/admin/settings/visit-mode failed:", err);
      return res
        .status(500)
        .json({ error: "Gagal mengubah mode kunjungan global." });
    }
  }
);

router.patch(
  "/settings/time-based-ticketing",
  async (req: AdminAuthenticatedRequest, res: Response) => {
    try {
      const enabled = (req.body as { enabled?: unknown })?.enabled;
      if (typeof enabled !== "boolean") {
        return res
          .status(400)
          .json({ error: "Field 'enabled' (boolean) wajib diisi." });
      }
      const updated = await setTimeBasedTicketingEnabled(
        enabled,
        req.admin!.id
      );
      return res.status(200).json({
        ticketingPolicy: formatTicketingPolicy(updated),
      });
    } catch (err) {
      console.error(
        "PATCH /api/admin/settings/time-based-ticketing failed:",
        err
      );
      return res.status(500).json({
        error: "Gagal memperbarui kebijakan jam penambahan tiket.",
      });
    }
  }
);

router.patch(
  "/settings/weather-rain",
  async (req: AdminAuthenticatedRequest, res: Response) => {
    try {
      const isRaining = (req.body as { isRaining?: unknown })?.isRaining;
      if (typeof isRaining !== "boolean") {
        return res
          .status(400)
          .json({ error: "Field 'isRaining' (boolean) wajib diisi." });
      }
      const weatherPolicy = await setAdventureRopesRainSuspended(
        isRaining,
        req.admin!.id
      );
      return res.status(200).json({ weatherPolicy });
    } catch (err) {
      console.error("PATCH /api/admin/settings/weather-rain failed:", err);
      return res.status(500).json({
        error: "Gagal memperbarui status cuaca Adventure Ropes.",
      });
    }
  }
);

// 3. Tickets: List, Manual Issue, Verify, Edit
router.get("/tickets", async (req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const rawAttr =
      typeof req.query.attractionId === "string"
        ? req.query.attractionId.trim()
        : "all";
    const attrFilter: AttractionId | undefined = isValidAttractionId(rawAttr)
      ? rawAttr
      : undefined;
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";

    const qrAttrFilter =
      attrFilter && isQrCapableAttraction(attrFilter) ? attrFilter : undefined;
    await expireStaleWorkerQrs(qrAttrFilter);

    const [qrTickets, visitorTickets, policySettings] = await Promise.all([
      prisma.workerQrTicket.findMany({
        where: {
          ...(attrFilter ? { attractionId: attrFilter } : {}),
          ...(q
            ? {
                OR: [
                  { posReceiptNumber: { contains: q, mode: "insensitive" } },
                  { claimCode: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 60,
      }),
      prisma.visitorTicket.findMany({
        where: {
          ...(attrFilter ? { attractionId: attrFilter } : {}),
          ...(q
            ? {
                OR: [
                  { receiptId: { contains: q, mode: "insensitive" } },
                  { claimCode: { contains: q, mode: "insensitive" } },
                  { holderName: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 60,
      }),
      getParkTicketingSettings(),
    ]);

    const qrBundlingByClaim = new Map<string, string | null>();
    const qrBundlingByReceipt = new Map<string, string | null>();
    const qrSourceByClaim = new Map<string, string>();
    const qrSourceByReceipt = new Map<string, string>();
    for (const qt of qrTickets) {
      qrSourceByClaim.set(qt.claimCode, qt.creationSource);
      qrSourceByReceipt.set(qt.posReceiptNumber, qt.creationSource);
      if (qt.bundlingName) {
        qrBundlingByClaim.set(qt.claimCode, qt.bundlingName);
        qrBundlingByReceipt.set(qt.posReceiptNumber, qt.bundlingName);
      }
    }

    return res.status(200).json({
      ticketingPolicy: formatTicketingPolicy(policySettings),
      qrTickets: qrTickets.map((qt) => ({
        id: qt.id,
        claimCode: qt.claimCode,
        posReceiptNumber: qt.posReceiptNumber,
        bundlingName: qt.bundlingName ?? null,
        creationSource: qt.creationSource,
        attractionId: qt.attractionId,
        attractionName: qt.attractionName,
        adultCount: qt.adultCount,
        childCount: qt.childCount,
        totalParticipants: qt.totalParticipants,
        status: qt.status,
        issuedByWorker: qt.issuedByWorker,
        createdAt: qt.createdAt.toISOString(),
        expiresAt: qt.expiresAt ? qt.expiresAt.toISOString() : null,
      })),
      visitorTickets: visitorTickets.map((vt) => ({
        id: vt.id,
        receiptId: vt.receiptId,
        claimCode: vt.claimCode,
        bundlingName:
          (vt.claimCode ? qrBundlingByClaim.get(vt.claimCode) : null) ??
          qrBundlingByReceipt.get(vt.receiptId) ??
          null,
        creationSource:
          (vt.claimCode ? qrSourceByClaim.get(vt.claimCode) : null) ??
          qrSourceByReceipt.get(vt.receiptId) ??
          undefined,
        attractionId: vt.attractionId,
        attractionName: vt.attractionName,
        holderName: vt.holderName,
        membersLabel: vt.membersLabel,
        queueStatus: vt.queueStatus,
        queuePosition: vt.queuePosition,
        validDateLine1: vt.validDateLine1,
        createdAt: vt.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("GET /api/admin/tickets failed:", err);
    return res.status(500).json({ error: "Gagal memuat data tiket." });
  }
});

router.post("/tickets", async (req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const admin = req.admin!;
    const body = (req.body ?? {}) as {
      holderName?: string;
      orderNumber?: string;
      orderRef?: string;
      bundlingName?: string;
      attractionId?: string;
      quantity?: number;
      validDate?: string;
      notes?: string;
      targetOrigin?: string;
    };

    const attractionId = String(body.attractionId || "").trim();
    if (!isValidAttractionId(attractionId)) {
      return res.status(400).json({ error: "Atraksi tidak valid." });
    }

    const orderNumber = (body.orderNumber || "").trim().toUpperCase();
    const bundlingName = (body.bundlingName || "").trim();
    const holderName = (body.holderName || "").trim() || "Visitor Manual";
    const quantity = Math.max(1, Math.floor(Number(body.quantity) || 1));

    if (!orderNumber && (!isQrCapableAttraction(attractionId) || !bundlingName)) {
      return res
        .status(400)
        .json({ error: "Nomor tiket / Order Number wajib diisi (atau isi Nama Bundling)." });
    }

    if (isQrCapableAttraction(attractionId)) {
      const result = await createWorkerQrTicket({
        posReceiptNumber: orderNumber,
        bundlingName: bundlingName || undefined,
        creationSource: bundlingName ? "BUNDLING_MANUAL" : "ADMIN_MANUAL",
        attractionId,
        adultCount: quantity,
        childCount: 0,
        issuedByWorker: admin.username,
        staffAccountId: admin.id,
      });

      if (!result.ok || !result.qr) {
        return res
          .status(result.statusCode ?? 400)
          .json({ error: result.error || "Gagal membuat tiket QR." });
      }

      const origin = body.targetOrigin || resolveRequestOrigin(req);
      const pngInfo = await generateWorkerQrPngFile(result.qr.claimCode, origin);

      return res.status(201).json({
        kind: "qr",
        qr: {
          ...result.qr,
          qrImageUrl: pngInfo.qrImageUrl,
          claimUrl: pngInfo.claimUrl,
        },
      });
    }

    // Wall Climbing manual visitor ticket
    const manualAccountId = "guest-admin-manual";
    await prisma.account.upsert({
      where: { id: manualAccountId },
      update: {},
      create: {
        id: manualAccountId,
        username: "guest_admin_manual",
        fullName: "Manual Admin Tickets",
        email: "manual@guest.sqpqueue.local",
        phone: "",
        passwordHash: "guest-manual-locked",
        isGuest: true,
      },
    });

    const newTicket: DbVisitorTicket = {
      id: `tkt-adm-wc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      accountId: manualAccountId,
      receiptId: orderNumber,
      ...(body.orderRef?.trim() ? { orderRef: body.orderRef.trim() } : {}),
      attractionId: "wall-climbing",
      attractionName: "Wall Climbing",
      cardThumbImage: "/assets/visitor/wall-climbing.png",
      myTicketsIllustration: "/assets/visitor/ticket-wall-climbing.png",
      myTicketsBg: "#FFFFFF",
      guestSummaryHome: `${quantity} Person`,
      guestSummaryMyTickets: `1 Ticket • ${quantity} Guest`,
      holderName,
      membersLabel: `${quantity} Member${quantity > 1 ? "s" : ""}`,
      validDateLine1: body.validDate?.trim() || "valid today",
      validDateLine2: "08.00 - 18.00",
      includes: [
        `${quantity} climber admission (Admin manual entry)`,
        "Full safety harness & helmet rental",
        ...(body.notes?.trim() ? [`Catatan: ${body.notes.trim()}`] : []),
      ],
      queueStatus: "not_joined",
      queuePosition: "W1N10",
      queueNodes: ["W1N08", "W1N09", "YOU"],
      estimatedBoardingTime: "16:45",
      joinedQueueAt: "15.30",
      createdAt: new Date().toISOString(),
    };

    const added = await addTicketsToAccount({
      accountId: manualAccountId,
      tickets: [newTicket],
    });
    if (!added.ok) {
      return res
        .status(400)
        .json({ error: added.error || "Gagal menyimpan tiket." });
    }

    await prisma.workerActivityLog.create({
      data: {
        attractionId: "wall-climbing",
        staffAccountId: admin.id,
        category: "QR_ISSUED",
        referenceCode: orderNumber,
        summary: `Admin mencatat tiket manual Wall Climbing untuk ${holderName} (${quantity} peserta)`,
        statusBadge: "MANUAL_ENTRY",
      },
    });

    return res.status(201).json({
      kind: "visitor-ticket",
      ticket: newTicket,
    });
  } catch (err) {
    console.error("POST /api/admin/tickets failed:", err);
    return res.status(500).json({ error: "Gagal menyimpan data tiket." });
  }
});

router.get(
  "/tickets/verify",
  async (req: AdminAuthenticatedRequest, res: Response) => {
    try {
      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
      if (!q) {
        return res
          .status(400)
          .json({ error: "Masukkan nomor tiket, order ref, atau kode QR." });
      }
      const rawAttr =
        typeof req.query.attractionId === "string"
          ? req.query.attractionId.trim()
          : "";
      const attrFilter: AttractionId | undefined = isValidAttractionId(rawAttr)
        ? rawAttr
        : undefined;

      const qrAttrFilter =
      attrFilter && isQrCapableAttraction(attrFilter) ? attrFilter : undefined;
    await expireStaleWorkerQrs(qrAttrFilter);

      const [qrTicket, visitorTickets] = await Promise.all([
        prisma.workerQrTicket.findFirst({
          where: {
            ...(attrFilter ? { attractionId: attrFilter } : {}),
            OR: [
              { posReceiptNumber: { equals: q, mode: "insensitive" } },
              { claimCode: { equals: q, mode: "insensitive" } },
            ],
          },
          orderBy: { createdAt: "desc" },
        }),
        prisma.visitorTicket.findMany({
          where: {
            ...(attrFilter ? { attractionId: attrFilter } : {}),
            OR: [
              { receiptId: { equals: q, mode: "insensitive" } },
              { orderRef: { equals: q, mode: "insensitive" } },
              { claimCode: { equals: q, mode: "insensitive" } },
              { id: { equals: q } },
            ],
          },
          orderBy: { createdAt: "desc" },
          take: 10,
        }),
      ]);

      const found = Boolean(qrTicket || visitorTickets.length > 0);
      return res.status(200).json({
        found,
        qrTicket: qrTicket
          ? {
              id: qrTicket.id,
              claimCode: qrTicket.claimCode,
              posReceiptNumber: qrTicket.posReceiptNumber,
              attractionId: qrTicket.attractionId,
              attractionName: qrTicket.attractionName,
              adultCount: qrTicket.adultCount,
              childCount: qrTicket.childCount,
              totalParticipants: qrTicket.totalParticipants,
              status: qrTicket.status,
              issuedByWorker: qrTicket.issuedByWorker,
              createdAt: qrTicket.createdAt.toISOString(),
              expiresAt: qrTicket.expiresAt
                ? qrTicket.expiresAt.toISOString()
                : null,
            }
          : null,
        visitorTickets: visitorTickets.map((vt) => ({
          id: vt.id,
          receiptId: vt.receiptId,
          claimCode: vt.claimCode,
          attractionId: vt.attractionId,
          attractionName: vt.attractionName,
          holderName: vt.holderName,
          membersLabel: vt.membersLabel,
          queueStatus: vt.queueStatus,
          queuePosition: vt.queuePosition,
          validDateLine1: vt.validDateLine1,
          createdAt: vt.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      console.error("GET /api/admin/tickets/verify failed:", err);
      return res.status(500).json({ error: "Gagal memverifikasi tiket." });
    }
  }
);

router.patch(
  "/tickets/:id",
  async (req: AdminAuthenticatedRequest, res: Response) => {
    try {
      const admin = req.admin!;
      const ticketId = String(req.params.id || "");
      const body = (req.body ?? {}) as {
        adultCount?: number;
        childCount?: number;
        reasonCategory?: string;
        reasonNote?: string;
      };

      const existing = await prisma.workerQrTicket.findUnique({
        where: { id: ticketId },
      });
      if (!existing) {
        return res.status(404).json({ error: "Tiket QR tidak ditemukan." });
      }
      if (!isValidAttractionId(existing.attractionId)) {
        return res.status(400).json({ error: "Atraksi tiket tidak valid." });
      }

      if (
        existing.status === "EXPIRED" ||
        isQrExpired(existing.expiresAt, existing.createdAt)
      ) {
        return res.status(400).json({
          error: "Tiket QR sudah EXPIRED dan tidak dapat diedit lagi.",
        });
      }

      const newAdults = Math.max(0, Math.floor(Number(body.adultCount) || 0));
      const newChildren = Math.max(0, Math.floor(Number(body.childCount) || 0));
      const newTotal = newAdults + newChildren;
      if (newTotal <= 0) {
        return res
          .status(400)
          .json({ error: "Jumlah peserta minimal 1 orang." });
      }

      const rideCfg = await prisma.rideOperationalConfig.findUnique({
        where: { id: existing.attractionId },
      });
      const capCfg = resolveParticipantCapConfig(
        existing.attractionId,
        rideCfg ?? undefined
      );
      if (newTotal > capCfg.maxParticipantsCap) {
        return res.status(400).json({
          error: `Total peserta (${newTotal}) melebihi batas maksimal ${capCfg.maxParticipantsCap}.`,
        });
      }

      const reasonCategory = (body.reasonCategory || "koreksi_admin").trim();
      const reasonNote =
        (body.reasonNote || "Diperbarui oleh Admin Operasional").trim();

      const updated = await prisma.$transaction(async (tx) => {
        const row = await tx.workerQrTicket.update({
          where: { id: existing.id },
          data: {
            adultCount: newAdults,
            childCount: newChildren,
            totalParticipants: newTotal,
          },
        });

        await tx.workerTicketEditLog.create({
          data: {
            workerQrTicketId: existing.id,
            attractionId: existing.attractionId,
            staffAccountId: admin.id,
            posReceiptNumber: existing.posReceiptNumber,
            previousAdults: existing.adultCount,
            previousChildren: existing.childCount,
            newAdults,
            newChildren,
            reasonCategory,
            reasonNote,
          },
        });

        await tx.workerActivityLog.create({
          data: {
            attractionId: existing.attractionId,
            staffAccountId: admin.id,
            category: "TICKET_EDITED",
            referenceCode: existing.posReceiptNumber,
            summary: `Admin mengubah peserta ${existing.posReceiptNumber}: ${existing.totalParticipants} -> ${newTotal} (${reasonNote})`,
            statusBadge: existing.status,
          },
        });

        return row;
      });

      return res.status(200).json({
        ok: true,
        qrTicket: {
          id: updated.id,
          claimCode: updated.claimCode,
          posReceiptNumber: updated.posReceiptNumber,
          attractionId: updated.attractionId,
          adultCount: updated.adultCount,
          childCount: updated.childCount,
          totalParticipants: updated.totalParticipants,
          status: updated.status,
        },
      });
    } catch (err) {
      console.error("PATCH /api/admin/tickets/:id failed:", err);
      return res.status(500).json({ error: "Gagal mengedit tiket." });
    }
  }
);

// 4. Incidents (List, Create, Supervisor Resolve/Dismiss)
router.get("/incidents", async (req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const rawAttr =
      typeof req.query.attractionId === "string"
        ? req.query.attractionId.trim()
        : "";
    const attrFilter: AttractionId | undefined = isValidAttractionId(rawAttr)
      ? rawAttr
      : undefined;
    const statusFilter =
      typeof req.query.status === "string" ? req.query.status.trim() : "";

    const rows = await prisma.workerIncidentReport.findMany({
      where: {
        ...(attrFilter ? { attractionId: attrFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
      },
      include: { staffAccount: { select: { username: true, fullName: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return res.status(200).json({
      incidents: rows.map((i) => ({
        id: i.id,
        attractionId: i.attractionId,
        attractionName: isValidAttractionId(i.attractionId)
          ? ATTRACTION_META[i.attractionId].name
          : i.attractionId,
        referenceNumber: i.referenceNumber,
        incidentType: i.incidentType,
        staffNotes: i.staffNotes,
        status: i.status,
        staffUsername: i.staffAccount.username,
        createdAt: i.createdAt.toISOString(),
        resolvedAt: i.resolvedAt ? i.resolvedAt.toISOString() : null,
      })),
    });
  } catch (err) {
    console.error("GET /api/admin/incidents failed:", err);
    return res.status(500).json({ error: "Gagal memuat daftar kendala." });
  }
});

router.post(
  "/incidents",
  async (req: AdminAuthenticatedRequest, res: Response) => {
    try {
      const admin = req.admin!;
      const body = (req.body ?? {}) as {
        attractionId?: string;
        referenceNumber?: string;
        incidentType?: string;
        staffNotes?: string;
      };

      const attractionId = String(body.attractionId || "").trim();
      if (!isValidAttractionId(attractionId)) {
        return res.status(400).json({ error: "Atraksi tidak valid." });
      }
      const referenceNumber = (body.referenceNumber || "GENERAL")
        .trim()
        .toUpperCase();
      const incidentType = (body.incidentType || "").trim();
      const staffNotes = (body.staffNotes || "").trim();

      if (!incidentType || staffNotes.length < 3) {
        return res.status(400).json({
          error: "Jenis kendala dan keterangan minimal 3 karakter wajib diisi.",
        });
      }

      const created = await prisma.$transaction(async (tx) => {
        const incident = await tx.workerIncidentReport.create({
          data: {
            attractionId,
            staffAccountId: admin.id,
            referenceNumber,
            incidentType,
            staffNotes,
            status: "PENDING_SUPERVISOR",
          },
        });

        await tx.workerActivityLog.create({
          data: {
            attractionId,
            staffAccountId: admin.id,
            category: "INCIDENT",
            referenceCode: referenceNumber,
            summary: `Kendala: ${incidentType} — ${staffNotes}`,
            statusBadge: "PENDING_SUPERVISOR",
          },
        });

        return incident;
      });

      return res.status(201).json({
        ok: true,
        incident: {
          id: created.id,
          attractionId: created.attractionId,
          referenceNumber: created.referenceNumber,
          incidentType: created.incidentType,
          staffNotes: created.staffNotes,
          status: created.status,
          staffUsername: admin.username,
          createdAt: created.createdAt.toISOString(),
          resolvedAt: null,
        },
      });
    } catch (err) {
      console.error("POST /api/admin/incidents failed:", err);
      return res.status(500).json({ error: "Gagal menyimpan kendala." });
    }
  }
);

router.patch(
  "/incidents/:id",
  async (req: AdminAuthenticatedRequest, res: Response) => {
    try {
      const admin = req.admin!;
      const incidentId = String(req.params.id || "");
      const body = (req.body ?? {}) as { status?: string };
      const status =
        body.status === "RESOLVED" ||
        body.status === "DISMISSED" ||
        body.status === "PENDING_SUPERVISOR"
          ? body.status
          : null;

      if (!status) {
        return res.status(400).json({
          error: "Status kendala harus RESOLVED, DISMISSED, atau PENDING_SUPERVISOR.",
        });
      }

      const existing = await prisma.workerIncidentReport.findUnique({
        where: { id: incidentId },
      });
      if (!existing) {
        return res.status(404).json({ error: "Laporan kendala tidak ditemukan." });
      }

      const updated = await prisma.$transaction(async (tx) => {
        const row = await tx.workerIncidentReport.update({
          where: { id: incidentId },
          data: {
            status,
            resolvedAt: status === "PENDING_SUPERVISOR" ? null : new Date(),
          },
        });

        await tx.workerActivityLog.create({
          data: {
            attractionId: existing.attractionId,
            staffAccountId: admin.id,
            category: "INCIDENT",
            referenceCode: existing.referenceNumber,
            summary: `Admin menandai kendala (${existing.incidentType}) sebagai ${status}`,
            statusBadge: status,
          },
        });

        return row;
      });

      return res.status(200).json({
        ok: true,
        incident: {
          id: updated.id,
          status: updated.status,
          resolvedAt: updated.resolvedAt ? updated.resolvedAt.toISOString() : null,
        },
      });
    } catch (err) {
      console.error("PATCH /api/admin/incidents/:id failed:", err);
      return res.status(500).json({ error: "Gagal memperbarui status kendala." });
    }
  }
);

// 5. Accounts & Guest Sessions (2-Day Persistence Visibility)
router.get("/accounts", async (_req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const now = Date.now();
    const [accounts, guestSessions, guestAccounts, staffAccounts] =
      await Promise.all([
        prisma.account.findMany({
          where: { isGuest: false, NOT: { id: { startsWith: "guest-" } } },
          include: { tickets: { select: { queueStatus: true } } },
          orderBy: { createdAt: "desc" },
        }),
        prisma.guestSession.findMany({
          orderBy: { createdAt: "desc" },
          take: 50,
        }),
        prisma.account.findMany({
          where: { id: { startsWith: "guest-" } },
          include: { tickets: { select: { queueStatus: true } } },
        }),
        prisma.staffAccount.findMany({
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            username: true,
            fullName: true,
            email: true,
            employeeCode: true,
            assignedAttractionId: true,
            isActive: true,
            mustChangePassword: true,
          },
        }),
      ]);

    const guestTicketCountMap = new Map<
      string,
      { active: number; history: number }
    >();
    for (const ga of guestAccounts) {
      guestTicketCountMap.set(ga.id, {
        active: ga.tickets.filter((t) => t.queueStatus !== "used").length,
        history: ga.tickets.filter((t) => t.queueStatus === "used").length,
      });
    }

    return res.status(200).json({
      registeredAccounts: accounts.map((acc) => ({
        id: acc.id,
        username: acc.username,
        fullName: acc.fullName,
        email: acc.email,
        phone: acc.phone,
        activeTicketCount: acc.tickets.filter((t) => t.queueStatus !== "used")
          .length,
        historyTicketCount: acc.tickets.filter((t) => t.queueStatus === "used")
          .length,
        createdAt: acc.createdAt.toISOString(),
      })),
      guestSessions: guestSessions.map((gs) => {
        const counts = guestTicketCountMap.get(`guest-${gs.id}`) ?? {
          active: 0,
          history: 0,
        };
        const remainingMs = gs.expiresAt.getTime() - now;
        const isExpired = remainingMs <= 0;
        const status = gs.revokedAt
          ? "Dicabut"
          : isExpired
            ? "Kedaluwarsa"
            : "Aktif";
        return {
          id: gs.id,
          status,
          activeTicketCount: counts.active,
          historyTicketCount: counts.history,
          remainingHours: Math.max(0, Math.round((remainingMs / 3600000) * 10) / 10),
          createdAt: gs.createdAt.toISOString(),
          lastActiveAt: (gs.lastActiveAt ?? gs.createdAt).toISOString(),
          expiresAt: gs.expiresAt.toISOString(),
        };
      }),
      staffAccounts,
    });
  } catch (err) {
    console.error("GET /api/admin/accounts failed:", err);
    return res.status(500).json({ error: "Gagal memuat daftar akun." });
  }
});

// 6. Reports & CSV Export
router.get("/reports", async (req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const data = await buildReportsData(req.query);
    return res.status(200).json(data);
  } catch (err) {
    console.error("GET /api/admin/reports failed:", err);
    return res.status(500).json({ error: "Gagal memuat laporan." });
  }
});

router.get(
  "/reports/export",
  async (req: AdminAuthenticatedRequest, res: Response) => {
    try {
      const data = await buildReportsData(req.query);
      const qrRecords = await prisma.workerQrTicket.findMany({
        select: {
          posReceiptNumber: true,
          claimCode: true,
          bundlingName: true,
          creationSource: true,
        },
        orderBy: { createdAt: "desc" },
        take: 500,
      });
      const bundlingLookup = new Map<string, string>();
      const sourceLookup = new Map<string, string>();
      const formatSourceCsv = (src: string) => {
        if (src === "POS_OCR") return "Struk POS (OCR)";
        if (src === "BUNDLING_MANUAL") return "Manual Bundling";
        if (src === "ADMIN_MANUAL") return "Manual Superadmin";
        return "Input Manual POS";
      };
      for (const q of qrRecords) {
        const formattedSrc = formatSourceCsv(q.creationSource);
        sourceLookup.set(q.posReceiptNumber, formattedSrc);
        sourceLookup.set(`REF-${q.posReceiptNumber}`, formattedSrc);
        sourceLookup.set(q.claimCode, formattedSrc);
        if (q.bundlingName) {
          bundlingLookup.set(q.posReceiptNumber, q.bundlingName);
          bundlingLookup.set(`REF-${q.posReceiptNumber}`, q.bundlingName);
          bundlingLookup.set(q.claimCode, q.bundlingName);
        }
      }
      const header = [
        "Waktu (ISO)",
        "Atraksi",
        "Kategori",
        "Referensi",
        "Sumber Input",
        "Bundling",
        "Status",
        "Petugas",
        "Ringkasan",
      ];
      const rows = data.logs.map((l) =>
        [
          l.createdAt,
          l.attractionName,
          l.category,
          l.referenceCode,
          sourceLookup.get(l.referenceCode) || "",
          bundlingLookup.get(l.referenceCode) || "",
          l.statusBadge,
          l.staffUsername,
          l.summary,
        ]
          .map(escapeCsvCell)
          .join(",")
      );
      const csv = `\uFEFF${[header.map(escapeCsvCell).join(","), ...rows].join(
        "\r\n"
      )}`;

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="sqp-admin-report.csv"'
      );
      return res.status(200).send(csv);
    } catch (err) {
      console.error("GET /api/admin/reports/export failed:", err);
      return res.status(500).json({ error: "Gagal mengekspor laporan CSV." });
    }
  }
);

// 7. Staff Operational Activities & Ticket Input History
router.get("/activities", async (req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const attrParam =
      typeof req.query.attractionId === "string" ? req.query.attractionId.trim() : "all";
    const categoryParam =
      typeof req.query.category === "string" ? req.query.category.trim().toUpperCase() : "ALL";
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";

    const catalog = await getAttractionCatalog();
    const nameMap = new Map(catalog.map((c) => [c.id, c.name]));

    const [logs, recentQrs, recentFreePasses] = await Promise.all([
      prisma.workerActivityLog.findMany({
        where: {
          ...(attrParam !== "all" && attrParam ? { attractionId: attrParam } : {}),
          ...(categoryParam !== "ALL" && categoryParam ? { category: categoryParam } : {}),
          ...(q
            ? {
                OR: [
                  { referenceCode: { contains: q, mode: "insensitive" } },
                  { summary: { contains: q, mode: "insensitive" } },
                  {
                    staffAccount: {
                      OR: [
                        { fullName: { contains: q, mode: "insensitive" } },
                        { username: { contains: q, mode: "insensitive" } },
                      ],
                    },
                  },
                ],
              }
            : {}),
        },
        include: {
          staffAccount: { select: { username: true, fullName: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 150,
      }),
      prisma.workerQrTicket.findMany({
        where: {
          ...(attrParam !== "all" && attrParam ? { attractionId: attrParam } : {}),
          ...(q
            ? {
                OR: [
                  { posReceiptNumber: { contains: q, mode: "insensitive" } },
                  { claimCode: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.visitorTicket.findMany({
        where: {
          ...(attrParam !== "all" && attrParam ? { attractionId: attrParam } : {}),
          ...(q
            ? {
                OR: [
                  { receiptId: { contains: q, mode: "insensitive" } },
                  { holderName: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 60,
      }),
    ]);

    const operationalLogs = logs.map((l) => ({
      id: l.id,
      createdAt: l.createdAt.toISOString(),
      staffName: l.staffAccount?.fullName || l.staffAccount?.username || "System",
      staffUsername: l.staffAccount?.username || "system",
      category: l.category,
      attractionId: l.attractionId,
      attractionName: nameMap.get(l.attractionId) || l.attractionId,
      referenceCode: l.referenceCode,
      detail: l.summary,
      statusBadge: l.statusBadge,
    }));

    const ticketInputLogs = [
      ...recentQrs.map((qr) => ({
        id: `qr-${qr.id}`,
        createdAt: qr.createdAt.toISOString(),
        staffName: qr.issuedByWorker || "Petugas",
        attractionId: qr.attractionId,
        attractionName: nameMap.get(qr.attractionId) || qr.attractionId,
        bundlingName: qr.bundlingName ?? null,
        creationSource: qr.creationSource,
        activityLabel: qr.bundlingName ? "Membuat QR Bundling" : "Membuat QR POS",
        detail: qr.bundlingName
          ? `Bundling: ${qr.bundlingName} · ${qr.totalParticipants} Tiket · ${qr.posReceiptNumber}`
          : `${qr.totalParticipants} Tiket · ${qr.posReceiptNumber}`,
        statusBadge: qr.status,
      })),
      ...recentFreePasses.map((t) => ({
        id: `vt-${t.id}`,
        createdAt: t.createdAt.toISOString(),
        staffName: t.holderName || "Pengunjung",
        attractionId: t.attractionId,
        attractionName: nameMap.get(t.attractionId) || t.attractionId,
        bundlingName: null,
        activityLabel: "Menginput data tiket",
        detail: `${t.membersLabel || "1 Tiket"} · ${t.receiptId}`,
        statusBadge: t.queueStatus.toUpperCase(),
      })),
    ].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

    return res.status(200).json({
      operationalLogs,
      ticketInputLogs,
    });
  } catch (err) {
    console.error("GET /api/admin/activities failed:", err);
    return res.status(500).json({ error: "Gagal memuat aktivitas petugas." });
  }
});

// 8. Staff Management CRUD (Manajemen Petugas)
router.get("/staff", async (req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const attractionId =
      typeof req.query.attractionId === "string" ? req.query.attractionId.trim() : "all";
    const statusParam =
      typeof req.query.status === "string" ? req.query.status.trim().toLowerCase() : "all";
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";

    const catalog = await getAttractionCatalog();
    const nameMap = new Map(catalog.map((c) => [c.id, c.name]));

    const rows = await prisma.staffAccount.findMany({
      where: {
        assignedAttractionId: { not: "ALL" },
        ...(attractionId !== "all" && attractionId ? { assignedAttractionId: attractionId } : {}),
        ...(statusParam === "active"
          ? { isActive: true }
          : statusParam === "inactive"
            ? { isActive: false }
            : {}),
        ...(q
          ? {
              OR: [
                { fullName: { contains: q, mode: "insensitive" } },
                { email: { contains: q, mode: "insensitive" } },
                { username: { contains: q, mode: "insensitive" } },
                { employeeCode: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        username: true,
        email: true,
        fullName: true,
        employeeCode: true,
        assignedAttractionId: true,
        isActive: true,
        mustChangePassword: true,
        createdAt: true,
      },
    });

    return res.status(200).json({
      staff: rows.map((r) => ({
        ...r,
        assignedAttractionName:
          nameMap.get(r.assignedAttractionId) || r.assignedAttractionId,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("GET /api/admin/staff failed:", err);
    return res.status(500).json({ error: "Gagal memuat data petugas." });
  }
});

router.post("/staff", async (req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const admin = req.admin!;
    const body = (req.body ?? {}) as {
      fullName?: string;
      email?: string;
      password?: string;
      assignedAttractionId?: string;
      isActive?: boolean;
    };

    const fullName = (body.fullName || "").trim();
    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";
    const assignedAttractionId = (body.assignedAttractionId || "").trim();
    const isActive = body.isActive !== false;

    if (!fullName || !email || !email.includes("@") || password.length < 6 || !assignedAttractionId) {
      return res.status(400).json({
        error: "Nama lengkap, email valid, password (minimal 6 karakter), dan wahana wajib diisi.",
      });
    }

    const existingEmail = await prisma.staffAccount.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
    });
    if (existingEmail) {
      return res.status(409).json({ error: "Email petugas sudah terdaftar." });
    }

    const baseUsername =
      (email.split("@")[0] ?? "")
        .replace(/[^a-z0-9._-]/gi, "")
        .toLowerCase() || "petugas";
    let username = baseUsername;
    let suffix = 1;
    while (
      await prisma.staffAccount.findFirst({
        where: { username: { equals: username, mode: "insensitive" } },
      })
    ) {
      suffix += 1;
      username = `${baseUsername}${suffix}`;
    }

    const employeeCode = `SQP-STF-${Date.now().toString(36).toUpperCase().slice(-5)}`;
    const created = await prisma.staffAccount.create({
      data: {
        username,
        email,
        fullName,
        employeeCode,
        passwordHash: hashPassword(password),
        assignedAttractionId,
        isActive,
        mustChangePassword: true,
      },
      select: {
        id: true,
        username: true,
        email: true,
        fullName: true,
        employeeCode: true,
        assignedAttractionId: true,
        isActive: true,
        mustChangePassword: true,
        createdAt: true,
      },
    });

    await prisma.workerActivityLog.create({
      data: {
        attractionId: assignedAttractionId,
        staffAccountId: admin.id,
        category: "QUEUE_STATUS",
        referenceCode: created.employeeCode,
        summary: `Superadmin menambahkan akun petugas "${created.fullName}" (${created.email})`,
        statusBadge: "CREATED",
      },
    });

    const catalog = await getAttractionCatalog();
    const assignedAttractionName =
      catalog.find((c) => c.id === assignedAttractionId)?.name || assignedAttractionId;

    return res.status(201).json({
      staff: {
        ...created,
        assignedAttractionName,
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("POST /api/admin/staff failed:", err);
    return res.status(500).json({ error: "Gagal menambahkan akun petugas." });
  }
});

router.patch("/staff/:staffId", async (req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const admin = req.admin!;
    const staffId = String(req.params.staffId || "").trim();
    const existing = await prisma.staffAccount.findUnique({ where: { id: staffId } });
    if (!existing) {
      return res.status(404).json({ error: "Akun petugas tidak ditemukan." });
    }
    if (existing.assignedAttractionId === "ALL") {
      return res.status(403).json({
        error: "Akun Superadmin tidak dapat diubah melalui menu Petugas.",
      });
    }

    const body = (req.body ?? {}) as {
      fullName?: string;
      email?: string;
      password?: string;
      assignedAttractionId?: string;
      isActive?: boolean;
      mustChangePassword?: boolean;
    };

    const fullName = (body.fullName ?? existing.fullName).trim();
    const email = (body.email ?? existing.email).trim().toLowerCase();
    const assignedAttractionId = (body.assignedAttractionId ?? existing.assignedAttractionId).trim();
    const isActive = typeof body.isActive === "boolean" ? body.isActive : existing.isActive;
    const password = (body.password || "").trim();
    const nextMustChangePassword =
      typeof body.mustChangePassword === "boolean"
        ? body.mustChangePassword
        : password
          ? true
          : undefined;

    if (!fullName || !email || !email.includes("@") || !assignedAttractionId) {
      return res.status(400).json({ error: "Nama lengkap, email valid, dan wahana wajib diisi." });
    }
    if (password && password.length < 6) {
      return res.status(400).json({ error: "Password baru minimal 6 karakter." });
    }

    const emailConflict = await prisma.staffAccount.findFirst({
      where: {
        id: { not: staffId },
        email: { equals: email, mode: "insensitive" },
      },
    });
    if (emailConflict) {
      return res.status(409).json({ error: "Email sudah digunakan oleh petugas lain." });
    }

    const updated = await prisma.staffAccount.update({
      where: { id: staffId },
      data: {
        fullName,
        email,
        assignedAttractionId,
        isActive,
        ...(typeof nextMustChangePassword === "boolean"
          ? { mustChangePassword: nextMustChangePassword }
          : {}),
        ...(password ? { passwordHash: hashPassword(password) } : {}),
      },
      select: {
        id: true,
        username: true,
        email: true,
        fullName: true,
        employeeCode: true,
        assignedAttractionId: true,
        isActive: true,
        mustChangePassword: true,
        createdAt: true,
      },
    });

    await prisma.workerActivityLog.create({
      data: {
        attractionId: updated.assignedAttractionId,
        staffAccountId: admin.id,
        category: "QUEUE_STATUS",
        referenceCode: updated.employeeCode,
        summary: `Superadmin memperbarui akun petugas "${updated.fullName}" (${updated.isActive ? "Aktif" : "Nonaktif"})`,
        statusBadge: "UPDATED",
      },
    });

    const catalog = await getAttractionCatalog();
    const assignedAttractionName =
      catalog.find((c) => c.id === updated.assignedAttractionId)?.name ||
      updated.assignedAttractionId;

    return res.status(200).json({
      staff: {
        ...updated,
        assignedAttractionName,
        createdAt: updated.createdAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("PATCH /api/admin/staff/:staffId failed:", err);
    return res.status(500).json({ error: "Gagal memperbarui akun petugas." });
  }
});

router.delete("/staff/:staffId", async (req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const admin = req.admin!;
    const staffId = String(req.params.staffId || "").trim();
    if (staffId === admin.id) {
      return res.status(400).json({ error: "Tidak dapat menghapus akun yang sedang aktif." });
    }
    const existing = await prisma.staffAccount.findUnique({ where: { id: staffId } });
    if (!existing) {
      return res.status(404).json({ error: "Akun petugas tidak ditemukan." });
    }
    if (existing.assignedAttractionId === "ALL") {
      return res.status(403).json({
        error: "Akun Superadmin tidak dapat dihapus melalui menu Petugas.",
      });
    }

    await prisma.staffAccount.delete({ where: { id: staffId } });
    await prisma.workerActivityLog.create({
      data: {
        attractionId: existing.assignedAttractionId,
        staffAccountId: admin.id,
        category: "QUEUE_STATUS",
        referenceCode: existing.employeeCode,
        summary: `Superadmin menghapus akun petugas "${existing.fullName}" (${existing.email})`,
        statusBadge: "DELETED",
      },
    });

    return res.status(200).json({ ok: true, deletedId: staffId });
  } catch (err) {
    console.error("DELETE /api/admin/staff/:staffId failed:", err);
    return res.status(500).json({ error: "Gagal menghapus akun petugas." });
  }
});

// 9. Worker Shift Lifecycle Alerts & Auto-Clock-Out Policy for Super Admin
const STAFF_ALERT_CATEGORIES = [
  "STAFF_SIGNOUT",
  "STAFF_LOGIN",
  "STAFF_RIDE_SWITCH",
  "STAFF_AUTO_CLOCKOUT",
] as const;

router.get("/settings/shift-policy", async (_req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const policy = await getParkShiftPolicySettings();
    return res.status(200).json(policy);
  } catch (err) {
    console.error("GET /api/admin/settings/shift-policy failed:", err);
    return res.status(500).json({ error: "Gagal memuat pengaturan shift petugas." });
  }
});

router.patch("/settings/shift-policy", async (req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const body = (req.body ?? {}) as {
      autoClockOutEnabled?: boolean;
      idleTimeoutMinutes?: number;
      shiftCutoffTimesWib?: string[] | string;
      enforceParkCloseCutoff?: boolean;
    };
    const updated = await setParkShiftPolicySettings(body, req.admin?.id ?? null);
    return res.status(200).json(updated);
  } catch (err) {
    console.error("PATCH /api/admin/settings/shift-policy failed:", err);
    return res.status(500).json({ error: "Gagal menyimpan pengaturan shift petugas." });
  }
});

router.get("/alerts/signouts", async (_req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const catalog = await getAttractionCatalog();
    const nameMap = new Map(catalog.map((c) => [c.id, c.name]));

    const logs = await prisma.workerActivityLog.findMany({
      where: {
        category: { in: [...STAFF_ALERT_CATEGORIES] },
        statusBadge: "UNREAD",
      },
      include: { staffAccount: { select: { username: true, fullName: true } } },
      orderBy: { createdAt: "desc" },
      take: 25,
    });

    return res.status(200).json({
      alerts: logs.map((l) => ({
        id: l.id,
        category: l.category,
        staffName: l.staffAccount?.fullName || l.staffAccount?.username || "Petugas",
        staffUsername: l.staffAccount?.username || "petugas",
        attractionId: l.attractionId,
        attractionName:
          nameMap.get(l.attractionId) ||
          (isValidAttractionId(l.attractionId)
            ? ATTRACTION_META[l.attractionId].name
            : l.attractionId),
        summary: l.summary,
        createdAt: l.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("GET /api/admin/alerts/signouts failed:", err);
    return res.status(500).json({ error: "Gagal memuat notifikasi aktivitas petugas." });
  }
});

router.patch(
  "/alerts/signouts/:id/ack",
  async (req: AdminAuthenticatedRequest, res: Response) => {
    try {
      const id = String(req.params.id || "").trim();
      const existing = await prisma.workerActivityLog.findUnique({ where: { id } });
      if (
        !existing ||
        !(STAFF_ALERT_CATEGORIES as readonly string[]).includes(existing.category)
      ) {
        return res.status(404).json({ error: "Notifikasi aktivitas petugas tidak ditemukan." });
      }
      await prisma.workerActivityLog.update({
        where: { id },
        data: { statusBadge: "READ" },
      });
      return res.status(200).json({ ok: true, id });
    } catch (err) {
      console.error("PATCH /api/admin/alerts/signouts/:id/ack failed:", err);
      return res.status(500).json({ error: "Gagal menandai notifikasi aktivitas petugas." });
    }
  }
);

router.post(
  "/alerts/signouts/ack-all",
  async (_req: AdminAuthenticatedRequest, res: Response) => {
    try {
      await prisma.workerActivityLog.updateMany({
        where: {
          category: { in: [...STAFF_ALERT_CATEGORIES] },
          statusBadge: "UNREAD",
        },
        data: { statusBadge: "READ" },
      });
      return res.status(200).json({ ok: true });
    } catch (err) {
      console.error("POST /api/admin/alerts/signouts/ack-all failed:", err);
      return res.status(500).json({ error: "Gagal menandai semua notifikasi aktivitas petugas." });
    }
  }
);

export default router;
