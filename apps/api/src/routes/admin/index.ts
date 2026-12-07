import { Router, Request, Response } from "express";
import authRouter from "./auth.routes.js";
import { prisma } from "../../lib/prisma.js";
import {
  AdminAuthenticatedRequest,
  requireAdminAuth,
} from "../../middleware/requireAdminAuth.js";
import {
  RIDE_METADATA,
  formatParkCloseLabelWib,
  getWibDayBoundsUtc,
  isPastParkCloseWib,
  isQrCapableAttraction,
  isQrExpired,
  isValidAttractionId,
  resolveParticipantCapConfig,
} from "../../lib/workerRules.js";
import {
  ParkTicketingSettings,
  getParkTicketingSettings,
  getParkWeatherSettings,
  setAdventureRopesRainSuspended,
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
  advanceRideQueueTurn,
  getRideQueueSnapshot,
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

async function buildAttractionSummary(attrId: AttractionId, origin: string) {
  const [rideCfg, snapshot, qrs, freePassCount] = await Promise.all([
    prisma.rideOperationalConfig.findUnique({ where: { id: attrId } }),
    getRideQueueSnapshot(attrId),
    isQrCapableAttraction(attrId)
      ? listWorkerQrTicketsWithPng(origin, attrId)
      : Promise.resolve([]),
    attrId === "wall-climbing"
      ? prisma.visitorTicket.count({
          where: { attractionId: "wall-climbing", queueStatus: { not: "used" } },
        })
      : Promise.resolve(0),
  ]);

  const capCfg = resolveParticipantCapConfig(attrId, rideCfg ?? undefined);
  const meta = ATTRACTION_META[attrId];

  return {
    id: attrId,
    name: meta.name,
    category: meta.category,
    location: meta.location,
    operationalStatus: snapshot.operationalStatus,
    maxParticipantsCap: capCfg.maxParticipantsCap,
    capMode: capCfg.capMode,
    activeBatchCode: snapshot.activeBatchCode,
    nextBatchCode: snapshot.nextBatchCode,
    waitingCount: snapshot.waitingBatchCount,
    calledCount: snapshot.calledCount,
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

  const [logs, incidents, completedTurns, missedTurns, qrIssuedCount, wcIssuedCount] =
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
    ]);

  return {
    summary: {
      ticketsIssued: qrIssuedCount + wcIssuedCount,
      completedTurns,
      missedTurns,
      pendingIncidents: incidents.filter((i) => i.status === "PENDING_SUPERVISOR")
        .length,
      resolvedIncidents: incidents.filter((i) => i.status === "RESOLVED").length,
    },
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

    const [
      attractions,
      qrToday,
      wcToday,
      activeQueueTotal,
      completedToday,
      pendingIncidents,
      activeGuestSessions,
      recentLogs,
      policySettings,
      weatherSettings,
    ] = await Promise.all([
      Promise.all(ALL_ATTRACTIONS.map((id) => buildAttractionSummary(id, origin))),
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
      prisma.workerIncidentReport.count({
        where: { status: "PENDING_SUPERVISOR" },
      }),
      prisma.guestSession.count({
        where: { revokedAt: null, expiresAt: { gt: now } },
      }),
      prisma.workerActivityLog.findMany({
        include: { staffAccount: { select: { username: true } } },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      getParkTicketingSettings(),
      getParkWeatherSettings(),
    ]);

    return res.status(200).json({
      stats: {
        ticketsToday: qrToday + wcToday,
        activeQueueTotal,
        completedToday,
        pendingIncidents,
        activeGuestSessions,
      },
      ticketingPolicy: formatTicketingPolicy(policySettings),
      weatherPolicy: weatherSettings,
      attractions,
      recentActivities: recentLogs.map((l) => ({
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
    });
  } catch (err) {
    console.error("GET /api/admin/dashboard failed:", err);
    return res.status(500).json({ error: "Gagal memuat dashboard admin." });
  }
});

// 2. All Attractions & Single Attraction Detail
router.get("/attractions", async (req: AdminAuthenticatedRequest, res: Response) => {
  try {
    const origin = resolveRequestOrigin(req);
    const attractions = await Promise.all(
      ALL_ATTRACTIONS.map((id) => buildAttractionSummary(id, origin))
    );
    return res.status(200).json({ attractions });
  } catch (err) {
    console.error("GET /api/admin/attractions failed:", err);
    return res.status(500).json({ error: "Gagal memuat daftar atraksi." });
  }
});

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
      const rawId = String(req.params.attractionId || "");
      if (!isValidAttractionId(rawId)) {
        return res.status(404).json({ error: "Atraksi tidak ditemukan." });
      }
      const admin = req.admin!;
      const body = (req.body ?? {}) as {
        operationalStatus?: string;
        maxParticipantsCap?: number;
      };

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
      const rawId = String(req.params.attractionId || "");
      if (!isValidAttractionId(rawId)) {
        return res.status(404).json({ error: "Atraksi tidak ditemukan." });
      }
      const body = (req.body ?? {}) as { outcome?: "COMPLETED" | "MISSED" };
      const advanceResult = await advanceRideQueueTurn({
        attractionId: rawId,
        outcome: body.outcome === "MISSED" ? "MISSED" : "COMPLETED",
        staffAccountId: req.admin!.id,
      });
      const snapshot = await getRideQueueSnapshot(rawId);
      return res.status(200).json({ advanceResult, snapshot });
    } catch (err) {
      console.error("POST /api/admin/attractions/:id/queue/advance failed:", err);
      return res.status(500).json({ error: "Gagal memajukan antrean." });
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

    return res.status(200).json({
      ticketingPolicy: formatTicketingPolicy(policySettings),
      qrTickets: qrTickets.map((qt) => ({
        id: qt.id,
        claimCode: qt.claimCode,
        posReceiptNumber: qt.posReceiptNumber,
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
    const holderName = (body.holderName || "").trim() || "Visitor Manual";
    const quantity = Math.max(1, Math.floor(Number(body.quantity) || 1));

    if (!orderNumber) {
      return res
        .status(400)
        .json({ error: "Nomor tiket / Order Number wajib diisi." });
    }

    if (isQrCapableAttraction(attractionId)) {
      const result = await createWorkerQrTicket({
        posReceiptNumber: orderNumber,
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
      const header = [
        "Waktu (ISO)",
        "Atraksi",
        "Kategori",
        "Referensi",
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

export default router;
