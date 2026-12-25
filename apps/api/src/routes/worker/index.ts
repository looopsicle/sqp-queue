import { Router, Request, Response } from "express";
import authRouter from "./auth.routes.js";
import { prisma } from "../../lib/prisma.js";
import {
  AuthenticatedRequest,
  requireQrCapableStaff,
  requireStaffAuth,
} from "../../middleware/requireStaffAuth.js";
import { isAttractionVisible } from "../../lib/featureFlags.js";
import {
  RIDE_METADATA,
  computeSameDayExpiryWib,
  formatParkCloseLabelWib,
  getWibDayBoundsUtc,
  isPastParkCloseWib,
  isQrCapableAttraction,
  isQrExpired,
  isValidRopesSubActivityId,
  resolveParticipantCapConfig,
} from "../../lib/workerRules.js";
import {
  createWorkerQrTicket,
  expireStaleWorkerQrs,
  generateWorkerQrPngFile,
  listWorkerQrTicketsWithPng,
} from "../../lib/prismaDbStore.js";
import { analyzeWorkerReceiptOcr } from "../../lib/workerOcrService.js";
import {
  QueueActionType,
  advanceRideQueueTurn,
  getRideQueueSnapshot,
  performRideQueueAction,
  setRideOperationalStatus,
} from "../../lib/workerQueueService.js";
import { resolveEffectiveRideVisitMode } from "../../lib/superAdminCatalog.js";
import {
  AdventureRopesSubId,
  AttractionId,
  QrCreationSource,
  RideOperationalStatus,
  RopesTicketScope,
  WorkerActivityRecord,
  WorkerConfigPayload,
  WorkerSimulationConcurrency,
  WorkerSimulationMode,
} from "../../data/dbTypes.js";
import {
  clearSimulatedTickets,
  simulateTicketBatch,
} from "../../lib/ticketSimulatorService.js";

const recentOcrVerifications = new Map<string, number>();

function recordOcrVerification(staffId: string, receiptNumber?: string | null) {
  const normalized = (receiptNumber || "").trim().toUpperCase();
  if (!normalized) return;
  const now = Date.now();
  if (recentOcrVerifications.size > 500) {
    for (const [k, exp] of recentOcrVerifications.entries()) {
      if (exp <= now) recentOcrVerifications.delete(k);
    }
  }
  recentOcrVerifications.set(`${staffId}:${normalized}`, now + 10 * 60 * 1000);
}

function consumeOcrVerification(staffId: string, receiptNumber?: string | null): boolean {
  const normalized = (receiptNumber || "").trim().toUpperCase();
  if (!normalized) return false;
  const key = `${staffId}:${normalized}`;
  const exp = recentOcrVerifications.get(key);
  if (!exp || exp <= Date.now()) {
    recentOcrVerifications.delete(key);
    return false;
  }
  recentOcrVerifications.delete(key);
  return true;
}
import {
  getParkTicketingSettings,
  getParkWeatherSettings,
  recordStaffSessionInteraction,
  setAdventureRopesRainSuspended,
  setTimeBasedTicketingEnabled,
} from "../../lib/parkSettingsService.js";

const router = Router();

router.use("/auth", authRouter);
router.use(requireStaffAuth);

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
  return process.env.FRONTEND_URL || "http://192.168.1.8:3000";
}

function rejectIfCrossRide(
  requestedAttractionId: unknown,
  assignedAttractionId: AttractionId,
  res: Response
): boolean {
  if (
    typeof requestedAttractionId === "string" &&
    requestedAttractionId.trim() !== "" &&
    requestedAttractionId !== assignedAttractionId
  ) {
    res.status(403).json({
      error: `Akses ditolak: Akun Anda terkunci untuk wahana "${RIDE_METADATA[assignedAttractionId].displayName}" dan tidak dapat mengakses "${requestedAttractionId}".`,
    });
    return true;
  }
  return false;
}

router.get("/config", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const staff = req.staff!;
    const attrId = staff.assignedAttractionId;
    const rideCfg = await prisma.rideOperationalConfig.findUnique({
      where: { id: attrId },
    });
    const meta = RIDE_METADATA[attrId];
    const capCfg = resolveParticipantCapConfig(attrId, rideCfg ?? undefined);
    const [policy, weather, visitMode] = await Promise.all([
      getParkTicketingSettings(),
      getParkWeatherSettings(),
      resolveEffectiveRideVisitMode(attrId),
    ]);
    const now = new Date();
    const expiry = computeSameDayExpiryWib(now);
    const clockPastParkClose = isPastParkCloseWib(now);
    const opStatus: RideOperationalStatus =
      rideCfg?.operationalStatus === "JEDA" ||
      rideCfg?.operationalStatus === "TUTUP"
        ? rideCfg.operationalStatus
        : "BUKA";

    const payload: WorkerConfigPayload = {
      staff,
      rideDisplayName: meta.displayName,
      rideBadgeLabel: meta.badgeLabel,
      canIssueQr: meta.canIssueQr,
      capMode: capCfg.capMode,
      maxParticipantsCap: capCfg.maxParticipantsCap,
      operationalStatus: opStatus,
      activeBatchCode:
        rideCfg?.activeBatchCode || `${meta.batchPrefix}-012`,
      parkCloseTimeWib: formatParkCloseLabelWib(now),
      expiresAtIso: expiry.toISOString(),
      isPastParkClose:
        policy.timeBasedTicketingEnabled && clockPastParkClose,
      clockPastParkClose,
      timeBasedTicketingEnabled: policy.timeBasedTicketingEnabled,
      adventureRopesRainSuspended: weather.adventureRopesRainSuspended,
      geminiAvailable: Boolean(
        (process.env.OPENROUTER_API_KEY || "").trim() ||
          (process.env.GEMINI_API_KEY || "").trim()
      ),
      effectiveVisitMode: visitMode.effectiveVisitMode,
      globalVisitMode: visitMode.globalMode,
      activeBatchCapacity: visitMode.activeBatchCapacity,
      activeBatchDurationMin: visitMode.activeBatchDurationMin,
      peakBatchCapacity: visitMode.peakBatchCapacity,
      peakBatchDurationMin: visitMode.peakBatchDurationMin,
      offPeakBatchCapacity: visitMode.offPeakBatchCapacity,
      offPeakBatchDurationMin: visitMode.offPeakBatchDurationMin,
      availableAttractions: (
        ["sqp-express", "adventure-ropes", "wall-climbing"] as AttractionId[]
      )
        .filter((id) => isAttractionVisible(id))
        .map((id) => ({
          id,
          displayName: RIDE_METADATA[id].displayName,
          badgeLabel: RIDE_METADATA[id].badgeLabel,
          canIssueQr: RIDE_METADATA[id].canIssueQr,
        })),
      ...(req.staffShiftWarning
        ? { shiftWarning: req.staffShiftWarning }
        : {}),
    };

    return res.status(200).json(payload);
  } catch (err) {
    console.error("GET /api/worker/config failed:", err);
    return res.status(500).json({ error: "Gagal memuat konfigurasi petugas." });
  }
});

router.patch(
  "/settings/time-based-ticketing",
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const enabled = (req.body as { enabled?: unknown })?.enabled;
      if (typeof enabled !== "boolean") {
        return res
          .status(400)
          .json({ error: "Field 'enabled' (boolean) wajib diisi." });
      }
      const updated = await setTimeBasedTicketingEnabled(
        enabled,
        req.staff!.id
      );
      const now = new Date();
      const clockPastParkClose = isPastParkCloseWib(now);
      return res.status(200).json({
        timeBasedTicketingEnabled: updated.timeBasedTicketingEnabled,
        clockPastParkClose,
        isPastParkClose:
          updated.timeBasedTicketingEnabled && clockPastParkClose,
        parkCloseTimeWib: formatParkCloseLabelWib(now),
        updatedAt: updated.updatedAt,
      });
    } catch (err) {
      console.error(
        "PATCH /api/worker/settings/time-based-ticketing failed:",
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
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const isRaining = (req.body as { isRaining?: unknown })?.isRaining;
      if (typeof isRaining !== "boolean") {
        return res
          .status(400)
          .json({ error: "Field 'isRaining' (boolean) wajib diisi." });
      }
      const updated = await setAdventureRopesRainSuspended(
        isRaining,
        req.staff!.id
      );
      return res.status(200).json(updated);
    } catch (err) {
      console.error("PATCH /api/worker/settings/weather-rain failed:", err);
      return res.status(500).json({
        error: "Gagal memperbarui status cuaca Adventure Ropes.",
      });
    }
  }
);

router.post(
  "/ocr",
  requireQrCapableStaff,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const staff = req.staff!;
      const body = (req.body ?? {}) as {
        attractionId?: string;
        imageDataUrl?: string;
        clientOcrText?: string;
        clientConfidence?: number;
      };

      if (rejectIfCrossRide(body.attractionId, staff.assignedAttractionId, res)) {
        return;
      }

      if (!isQrCapableAttraction(staff.assignedAttractionId)) {
        return res.status(403).json({
          error: "Scan Struk OCR tidak tersedia untuk wahana ini.",
        });
      }

      const result = await analyzeWorkerReceiptOcr({
        expectedAttractionId: staff.assignedAttractionId,
        imageDataUrl: body.imageDataUrl,
        clientOcrText: body.clientOcrText,
        clientConfidence: body.clientConfidence,
      });

      if (result.orderNumber) {
        recordOcrVerification(staff.id, result.orderNumber);
      }
      if (req.staffSessionId) {
        void recordStaffSessionInteraction(req.staffSessionId);
      }

      return res.status(200).json(result);
    } catch (err) {
      console.error("POST /api/worker/ocr failed:", err);
      return res.status(500).json({ error: "Gagal memproses OCR struk POS." });
    }
  }
);

router.get("/qr", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const staff = req.staff!;
    if (!isQrCapableAttraction(staff.assignedAttractionId)) {
      return res.status(200).json({ qrs: [] });
    }
    const origin = resolveRequestOrigin(req);
    const qrs = await listWorkerQrTicketsWithPng(
      origin,
      staff.assignedAttractionId
    );
    return res.status(200).json({ qrs });
  } catch (err) {
    console.error("GET /api/worker/qr failed:", err);
    return res.status(500).json({ error: "Gagal memuat daftar QR wahana." });
  }
});

router.post(
  "/qr",
  requireQrCapableStaff,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const staff = req.staff!;
      const body = (req.body ?? {}) as {
        posReceiptNumber?: string;
        attractionId?: string;
        adultCount?: number;
        childCount?: number;
        bundlingName?: string;
        creationSource?: string;
        ropesActivityScope?: RopesTicketScope;
        targetOrigin?: string;
      };

      if (rejectIfCrossRide(body.attractionId, staff.assignedAttractionId, res)) {
        return;
      }

      const resolvedCreationSource: QrCreationSource = body.bundlingName?.trim()
        ? "BUNDLING_MANUAL"
        : body.creationSource === "POS_OCR" &&
            consumeOcrVerification(staff.id, body.posReceiptNumber)
          ? "POS_OCR"
          : "POS_MANUAL";

      const result = await createWorkerQrTicket({
        posReceiptNumber: body.posReceiptNumber,
        attractionId: staff.assignedAttractionId,
        adultCount: body.adultCount ?? 0,
        childCount: body.childCount ?? 0,
        bundlingName: body.bundlingName,
        creationSource: resolvedCreationSource,
        ropesActivityScope:
          body.ropesActivityScope === "roll-glider-only"
            ? "roll-glider-only"
            : "all-three",
        issuedByWorker: staff.username,
        staffAccountId: staff.id,
      });
      if (req.staffSessionId) {
        void recordStaffSessionInteraction(req.staffSessionId);
      }

      if (!result.ok || !result.qr) {
        return res
          .status(result.statusCode ?? 400)
          .json({ error: result.error });
      }

      const origin = body.targetOrigin || resolveRequestOrigin(req);
      const pngInfo = await generateWorkerQrPngFile(result.qr.claimCode, origin);
      const allQrs = await listWorkerQrTicketsWithPng(
        origin,
        staff.assignedAttractionId as "sqp-express" | "adventure-ropes"
      );
      const savedQr = allQrs.find((q) => q.id === result.qr!.id) || {
        ...result.qr,
        qrImageUrl: pngInfo.qrImageUrl,
        claimUrl: pngInfo.claimUrl,
      };

      if (req.staffSessionId) {
      void recordStaffSessionInteraction(req.staffSessionId);
    }
    return res.status(201).json({ qr: savedQr, qrs: allQrs });
    } catch (err) {
      console.error("POST /api/worker/qr failed:", err);
      return res.status(400).json({ error: "Gagal menerbitkan tiket QR." });
    }
  }
);

router.get(
  "/qr/search",
  requireQrCapableStaff,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const staff = req.staff!;
      const attrId = staff.assignedAttractionId;
      if (!isQrCapableAttraction(attrId)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }

      const query =
        typeof req.query.q === "string" ? req.query.q.trim().toUpperCase() : "";
      if (!query) {
        return res
          .status(400)
          .json({ error: "Masukkan nomor struk POS atau kode klaim QR." });
      }

      await expireStaleWorkerQrs(attrId);

      const match = await prisma.workerQrTicket.findFirst({
        where: {
          attractionId: attrId,
          OR: [
            { posReceiptNumber: { equals: query, mode: "insensitive" } },
            { claimCode: { equals: query, mode: "insensitive" } },
          ],
        },
        include: { claimedByAccount: { select: { username: true } } },
      });

      if (!match) {
        const crossRide = await prisma.workerQrTicket.findFirst({
          where: {
            OR: [
              { posReceiptNumber: { equals: query, mode: "insensitive" } },
              { claimCode: { equals: query, mode: "insensitive" } },
            ],
          },
          select: { attractionId: true },
        });
        if (crossRide) {
          return res.status(403).json({
            error: `Struk "${query}" terdaftar pada wahana lain dan terkunci dari portal ${RIDE_METADATA[attrId].displayName}.`,
          });
        }
        return res.status(404).json({
          error: `Tiket dengan referensi "${query}" tidak ditemukan untuk ${RIDE_METADATA[attrId].displayName}.`,
        });
      }

      const linkedVisitorTicket = await prisma.visitorTicket.findFirst({
        where: {
          OR: [
            { workerQrTicketId: match.id },
            { claimCode: match.claimCode },
          ],
        },
        select: { id: true, queueStatus: true },
      });

      const now = new Date();
      const expired =
        match.status === "EXPIRED" ||
        isQrExpired(match.expiresAt, match.createdAt, now);
      const used = linkedVisitorTicket?.queueStatus === "used";

      let editable = true;
      let lockReason: string | undefined;

      if (expired) {
        editable = false;
        lockReason = `Tiket berstatus EXPIRED (batas ${formatParkCloseLabelWib(
          match.expiresAt ?? match.createdAt
        )}) dan tidak dapat diubah.`;
      } else if (used) {
        editable = false;
        lockReason =
          "Tiket sudah berstatus USED sehingga terkunci. Gunakan Catat Kendala untuk tindak lanjut supervisor.";
      }

      const origin = resolveRequestOrigin(req);
      const qrs = await listWorkerQrTicketsWithPng(origin, attrId);
      const hydrated = qrs.find((q) => q.id === match.id);

      return res.status(200).json({
        qr: hydrated,
        editable,
        lockReason,
      });
    } catch (err) {
      console.error("GET /api/worker/qr/search failed:", err);
      return res.status(500).json({ error: "Gagal mencari data tiket." });
    }
  }
);

router.patch(
  "/qr/:id",
  requireQrCapableStaff,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const staff = req.staff!;
      const attrId = staff.assignedAttractionId;
      if (!isQrCapableAttraction(attrId)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }

      const id = String(req.params.id || "");
      const body = (req.body ?? {}) as {
        adultCount?: number;
        childCount?: number;
        reasonCategory?: string;
        reasonNote?: string;
      };

      const reasonCategory = (body.reasonCategory || "").trim();
      const reasonNote = (body.reasonNote || "").trim();
      if (!reasonCategory || reasonNote.length < 5) {
        return res.status(400).json({
          error:
            "Alasan Edit wajib dipilih dan catatan petugas minimal 5 karakter.",
        });
      }

      const existing = await prisma.workerQrTicket.findUnique({
        where: { id },
      });
      if (!existing) {
        return res.status(404).json({ error: "Tiket QR tidak ditemukan." });
      }
      if (existing.attractionId !== attrId) {
        return res.status(403).json({
          error: "Akses ditolak: Tiket milik wahana lain.",
        });
      }

      const now = new Date();
      if (
        existing.status === "EXPIRED" ||
        isQrExpired(existing.expiresAt, existing.createdAt, now)
      ) {
        if (existing.status === "AVAILABLE") {
          await prisma.workerQrTicket.update({
            where: { id: existing.id },
            data: { status: "EXPIRED" },
          });
        }
        return res.status(409).json({
          error:
            "Tiket sudah EXPIRED dan tidak dapat diubah lagi.",
        });
      }

      const linkedVisitor = await prisma.visitorTicket.findFirst({
        where: {
          OR: [
            { workerQrTicketId: existing.id },
            { claimCode: existing.claimCode },
          ],
        },
      });
      if (linkedVisitor?.queueStatus === "used") {
        return res.status(409).json({
          error:
            "Tiket sudah berstatus USED sehingga tidak diperbolehkan diedit. Gunakan menu Catat Kendala.",
        });
      }

      const newAdults = Math.max(0, Math.floor(Number(body.adultCount) || 0));
      const newChildren = Math.max(
        0,
        Math.floor(Number(body.childCount) || 0)
      );
      const totalParticipants = newAdults + newChildren;
      if (totalParticipants <= 0) {
        return res.status(400).json({ error: "Minimal harus ada 1 peserta." });
      }

      const rideCfg = await prisma.rideOperationalConfig.findUnique({
        where: { id: attrId },
      });
      const capCfg = resolveParticipantCapConfig(attrId, rideCfg ?? undefined);
      if (totalParticipants > capCfg.maxParticipantsCap) {
        return res.status(400).json({
          error: `Total peserta (${totalParticipants}) melebihi batas maksimal ${capCfg.maxParticipantsCap} peserta per struk.`,
        });
      }

      const isExpress = attrId === "sqp-express";
      const unitWord = isExpress ? "Passengers" : "Guests";
      const breakdownText =
        newAdults > 0 && newChildren > 0
          ? `${newAdults} dewasa · ${newChildren} anak`
          : newChildren > 0
          ? `${newChildren} anak`
          : `${newAdults} dewasa`;
      const updatedIncludes = isExpress
        ? [
            `${totalParticipants} passengers (${breakdownText})`,
            "1x Train Ride per Passenger",
            `POS Receipt #${existing.posReceiptNumber}`,
            `Claim QR: ${existing.claimCode}`,
          ]
        : [
            `${totalParticipants} Roll Glider riders (${breakdownText})`,
            "Full safety harness & helmet included",
            `POS Receipt #${existing.posReceiptNumber}`,
            `Claim QR: ${existing.claimCode}`,
          ];

      await prisma.$transaction(async (tx) => {
        await tx.workerQrTicket.update({
          where: { id: existing.id },
          data: {
            adultCount: newAdults,
            childCount: newChildren,
            totalParticipants,
          },
        });

        if (linkedVisitor) {
          await tx.visitorTicket.update({
            where: { id: linkedVisitor.id },
            data: {
              guestSummaryHome:
                totalParticipants === 1
                  ? "1 Person"
                  : `${totalParticipants} members`,
              guestSummaryMyTickets: `1 Ticket • ${totalParticipants} ${unitWord}`,
              membersLabel: `${totalParticipants} ${
                totalParticipants === 1 ? "Member" : "Members"
              } (${breakdownText})`,
              includesJson: JSON.stringify(updatedIncludes),
            },
          });
        }

        await tx.workerTicketEditLog.create({
          data: {
            workerQrTicketId: existing.id,
            attractionId: attrId,
            staffAccountId: staff.id,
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
            attractionId: attrId,
            staffAccountId: staff.id,
            category: "TICKET_EDITED",
            referenceCode: `REF-${existing.posReceiptNumber}`,
            summary: `Jumlah peserta diubah ${existing.totalParticipants} -> ${totalParticipants} orang (${reasonCategory}: ${reasonNote})`,
            statusBadge: "EDITED",
            metadataJson: JSON.stringify({
              previousTotal: existing.totalParticipants,
              newTotal: totalParticipants,
              reasonCategory,
              reasonNote,
            }),
          },
        });
      });

      const origin = resolveRequestOrigin(req);
      const qrs = await listWorkerQrTicketsWithPng(origin, attrId);
      const updatedQr = qrs.find((q) => q.id === existing.id);
      if (req.staffSessionId) {
        void recordStaffSessionInteraction(req.staffSessionId);
      }

      return res.status(200).json({
        ok: true,
        qr: updatedQr,
        qrs,
      });
    } catch (err) {
      console.error("PATCH /api/worker/qr/:id failed:", err);
      return res.status(500).json({ error: "Gagal menyimpan perubahan tiket." });
    }
  }
);

async function buildFullQueueSnapshot(
  attrId: AttractionId,
  origin: string,
  subActivityId?: AdventureRopesSubId | undefined
) {
  const [snapshot, qrRows, freePassCount] = await Promise.all([
    getRideQueueSnapshot(attrId, subActivityId),
    isQrCapableAttraction(attrId)
      ? listWorkerQrTicketsWithPng(origin, attrId)
      : Promise.resolve([]),
    attrId === "wall-climbing"
      ? prisma.visitorTicket.count({
          where: { attractionId: "wall-climbing", queueStatus: { not: "used" } },
        })
      : Promise.resolve(0),
  ]);

  return {
    snapshot: {
      ...snapshot,
      issuedQrCount: qrRows.length,
      availableQrCount: qrRows.filter((q) => q.status === "AVAILABLE").length,
      claimedQrCount: qrRows.filter((q) => q.status === "CLAIMED").length,
      expiredQrCount: qrRows.filter((q) => q.status === "EXPIRED").length,
      freePassCount,
    },
    qrs: qrRows,
  };
}

router.get("/queue", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const staff = req.staff!;
    const rawStation =
      typeof req.query.station === "string" ? req.query.station.trim() : "";
    const subActivityId = isValidRopesSubActivityId(rawStation)
      ? rawStation
      : undefined;
    const { snapshot } = await buildFullQueueSnapshot(
      staff.assignedAttractionId,
      resolveRequestOrigin(req),
      subActivityId
    );
    return res.status(200).json(snapshot);
  } catch (err) {
    console.error("GET /api/worker/queue failed:", err);
    return res.status(500).json({ error: "Gagal memuat monitoring antrean." });
  }
});

router.patch(
  "/queue/status",
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const staff = req.staff!;
      const body = (req.body ?? {}) as {
        attractionId?: string;
        status?: string;
      };

      if (rejectIfCrossRide(body.attractionId, staff.assignedAttractionId, res)) {
        return;
      }

      const nextStatus: RideOperationalStatus | null =
        body.status === "BUKA" ||
        body.status === "JEDA" ||
        body.status === "TUTUP"
          ? body.status
          : null;

      if (!nextStatus) {
        return res.status(400).json({
          error: "Status operasional harus BUKA, JEDA, atau TUTUP.",
        });
      }

      await setRideOperationalStatus({
        attractionId: staff.assignedAttractionId,
        status: nextStatus,
        staffAccountId: staff.id,
      });
      if (req.staffSessionId) {
        void recordStaffSessionInteraction(req.staffSessionId);
      }

      const rawStation =
        typeof body.attractionId === "string" ? body.attractionId : "";
      const subActivityId = isValidRopesSubActivityId(rawStation)
        ? rawStation
        : undefined;
      const snapshot = await getRideQueueSnapshot(
        staff.assignedAttractionId,
        subActivityId
      );
      return res.status(200).json(snapshot);
    } catch (err) {
      console.error("PATCH /api/worker/queue/status failed:", err);
      return res
        .status(500)
        .json({ error: "Gagal mengubah status operasional wahana." });
    }
  }
);

router.post(
  "/queue/advance",
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const staff = req.staff!;
      const body = (req.body ?? {}) as {
        action?: QueueActionType;
        entryId?: string;
        outcome?: "COMPLETED" | "MISSED";
        subActivityId?: string;
      };
      const subActivityId = isValidRopesSubActivityId(body.subActivityId)
        ? body.subActivityId
        : undefined;

      const adv =
        body.action === "CALL" ||
        body.action === "MISSED" ||
        body.action === "COMPLETE"
          ? await performRideQueueAction({
              attractionId: staff.assignedAttractionId,
              subActivityId,
              action: body.action,
              entryId: body.entryId,
              staffAccountId: staff.id,
            })
          : await advanceRideQueueTurn({
              attractionId: staff.assignedAttractionId,
              subActivityId,
              outcome: body.outcome === "MISSED" ? "MISSED" : "COMPLETED",
              staffAccountId: staff.id,
            });
      if (req.staffSessionId) {
        void recordStaffSessionInteraction(req.staffSessionId);
      }

      const snapshot = await getRideQueueSnapshot(
        staff.assignedAttractionId,
        subActivityId
      );
      return res.status(200).json({
        ...snapshot,
        advanceResult: adv,
      });
    } catch (err) {
      console.error("POST /api/worker/queue/advance failed:", err);
      return res
        .status(500)
        .json({ error: "Gagal memajukan giliran antrean." });
    }
  }
);

router.post(
  "/simulate/tickets",
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const staff = req.staff!;
      const body = (req.body ?? {}) as {
        count?: number;
        mode?: WorkerSimulationMode;
        concurrency?: WorkerSimulationConcurrency;
        targetOrigin?: string;
      };

      const origin = body.targetOrigin || resolveRequestOrigin(req);
      const report = await simulateTicketBatch({
        attractionId: staff.assignedAttractionId,
        count: body.count,
        mode: body.mode,
        concurrency: body.concurrency,
        staffUsername: staff.username,
        staffAccountId: staff.id,
        targetOrigin: origin,
      });

      const { snapshot, qrs } = await buildFullQueueSnapshot(
        staff.assignedAttractionId,
        origin
      );
      return res.status(200).json({
        ...snapshot,
        report,
        qrs,
      });
    } catch (err) {
      console.error("POST /api/worker/simulate/tickets failed:", err);
      return res
        .status(500)
        .json({ error: "Gagal menjalankan simulasi pembuatan tiket." });
    }
  }
);

router.delete(
  "/simulate/tickets",
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const staff = req.staff!;
      const cleared = await clearSimulatedTickets(staff.assignedAttractionId);
      const { snapshot, qrs } = await buildFullQueueSnapshot(
        staff.assignedAttractionId,
        resolveRequestOrigin(req)
      );
      return res.status(200).json({
        ...snapshot,
        cleared,
        qrs,
      });
    } catch (err) {
      console.error("DELETE /api/worker/simulate/tickets failed:", err);
      return res
        .status(500)
        .json({ error: "Gagal membersihkan data simulasi tiket." });
    }
  }
);

router.post("/incidents", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const staff = req.staff!;
    const attrId = staff.assignedAttractionId;
    const body = (req.body ?? {}) as {
      attractionId?: string;
      referenceNumber?: string;
      incidentType?: string;
      staffNotes?: string;
    };

    if (rejectIfCrossRide(body.attractionId, attrId, res)) {
      return;
    }

    const referenceNumber = (body.referenceNumber || "").trim();
    const incidentType = (body.incidentType || "").trim();
    const staffNotes = (body.staffNotes || "").trim();

    if (!referenceNumber || !incidentType || staffNotes.length < 3) {
      return res.status(400).json({
        error:
          "Nomor struk/referensi, jenis kendala, dan catatan petugas wajib diisi.",
      });
    }

    const matchedQr = await prisma.workerQrTicket.findFirst({
      where: {
        attractionId: attrId,
        OR: [
          { posReceiptNumber: { equals: referenceNumber, mode: "insensitive" } },
          { claimCode: { equals: referenceNumber, mode: "insensitive" } },
        ],
      },
      select: { id: true },
    });

    const created = await prisma.$transaction(async (tx) => {
      const incident = await tx.workerIncidentReport.create({
        data: {
          attractionId: attrId,
          staffAccountId: staff.id,
          workerQrTicketId: matchedQr?.id ?? null,
          referenceNumber: referenceNumber.toUpperCase(),
          incidentType,
          staffNotes,
          status: "PENDING_SUPERVISOR",
        },
      });

      await tx.workerActivityLog.create({
        data: {
          attractionId: attrId,
          staffAccountId: staff.id,
          category: "INCIDENT",
          referenceCode: referenceNumber.toUpperCase(),
          summary: `Kendala: ${incidentType} — ${staffNotes}`,
          statusBadge: "PENDING_SUPERVISOR",
          metadataJson: JSON.stringify({
            incidentId: incident.id,
            incidentType,
          }),
        },
      });

      return incident;
    });

    if (req.staffSessionId) {
      void recordStaffSessionInteraction(req.staffSessionId);
    }
    return res.status(201).json({
      ok: true,
      incident: {
        id: created.id,
        referenceNumber: created.referenceNumber,
        incidentType: created.incidentType,
        staffNotes: created.staffNotes,
        status: created.status,
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("POST /api/worker/incidents failed:", err);
    return res.status(500).json({ error: "Gagal mencatat laporan kendala." });
  }
});

router.get("/history", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const staff = req.staff!;
    const attrId = staff.assignedAttractionId;

    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const statusFilter =
      typeof req.query.status === "string"
        ? req.query.status.trim().toUpperCase()
        : "ALL";
    const dateFilter =
      typeof req.query.date === "string" ? req.query.date.trim() : "today";

    const dayBounds =
      dateFilter === "all"
        ? null
        : getWibDayBoundsUtc(dateFilter === "today" ? undefined : dateFilter);

    const rows = await prisma.workerActivityLog.findMany({
      where: {
        attractionId: attrId,
        ...(dayBounds
          ? {
              createdAt: {
                gte: dayBounds.start,
                lt: dayBounds.end,
              },
            }
          : {}),
        ...(statusFilter !== "ALL" && statusFilter !== ""
          ? {
              OR: [
                { statusBadge: statusFilter },
                { category: statusFilter },
              ],
            }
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
      orderBy: { createdAt: "desc" },
      take: 150,
    });

    const items: WorkerActivityRecord[] = rows.map((r) => ({
      id: r.id,
      attractionId: attrId,
      category: r.category as WorkerActivityRecord["category"],
      referenceCode: r.referenceCode,
      summary: r.summary,
      statusBadge: r.statusBadge,
      metadataJson: r.metadataJson ?? undefined,
      createdAt: r.createdAt.toISOString(),
    }));

    return res.status(200).json({ items });
  } catch (err) {
    console.error("GET /api/worker/history failed:", err);
    return res.status(500).json({ error: "Gagal memuat riwayat & laporan." });
  }
});

export default router;
