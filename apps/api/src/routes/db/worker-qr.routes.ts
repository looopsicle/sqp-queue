import { Router, Request, Response } from "express";
import {
  createWorkerQrTicket,
  generateWorkerQrPngFile,
  listWorkerQrTicketsWithPng,
} from "../../lib/prismaDbStore.js";

const router = Router();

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

router.get("/", async (req: Request, res: Response) => {
  try {
    const origin = resolveRequestOrigin(req);
    const qrs = await listWorkerQrTicketsWithPng(origin);
    return res.status(200).json({ qrs });
  } catch (err) {
    console.error("GET /api/db/worker-qr failed:", err);
    return res.status(500).json({ error: "Gagal memuat daftar QR." });
  }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as {
      posReceiptNumber?: string;
      attractionId?: string;
      adultCount?: number;
      childCount?: number;
      bundlingName?: string;
      issuedByWorker?: string;
      targetOrigin?: string;
    };

    const result = await createWorkerQrTicket({
      posReceiptNumber: body.posReceiptNumber,
      attractionId: body.attractionId || "",
      adultCount: body.adultCount ?? 0,
      childCount: body.childCount ?? 0,
      bundlingName: body.bundlingName,
      issuedByWorker: body.issuedByWorker,
    });

    if (!result.ok || !result.qr) {
      return res
        .status(result.statusCode ?? 400)
        .json({ error: result.error });
    }

    const origin = body.targetOrigin || resolveRequestOrigin(req);
    const pngInfo = await generateWorkerQrPngFile(result.qr.claimCode, origin);
    const allQrs = await listWorkerQrTicketsWithPng(origin);
    const savedQr = allQrs.find((q) => q.id === result.qr!.id) || {
      ...result.qr,
      qrImageUrl: pngInfo.qrImageUrl,
      claimUrl: pngInfo.claimUrl,
    };

    return res.status(201).json({ qr: savedQr, qrs: allQrs });
  } catch {
    return res.status(400).json({ error: "Request body tidak valid." });
  }
});

export default router;
