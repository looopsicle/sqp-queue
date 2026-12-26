import { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { StaffProfilePublic } from "../data/dbTypes.js";
import {
  clearStaffSessionInteraction,
  evaluateStaffSessionShiftExpiry,
  getParkShiftPolicySettings,
  getParkTicketingSettings,
  getStaffSessionLastInteraction,
} from "../lib/parkSettingsService.js";
import {
  hashSessionToken,
  isQrCapableAttraction,
  isValidAttractionId,
  parseCookies,
} from "../lib/workerRules.js";

export const STAFF_COOKIE_NAME = "sqp_staff_session";

export interface StaffShiftWarningPayload {
  autoClockOutEnabled: boolean;
  secondsRemaining: number | null;
  reason: "IDLE" | "SHIFT_CUTOFF" | "PARK_CLOSE" | null;
  nextCutoffLabelWib?: string | undefined;
}

export interface AuthenticatedRequest extends Request {
  staff?: StaffProfilePublic;
  staffSessionId?: string;
  staffShiftWarning?: StaffShiftWarningPayload;
}

export type ResolvedStaffSessionResult =
  | {
      status: "ok";
      staff: StaffProfilePublic;
      sessionId: string;
      sessionCreatedAt: Date;
      shiftWarning: StaffShiftWarningPayload;
    }
  | {
      status: "auto_clockout";
      reasonMessage: string;
    }
  | {
      status: "unauthenticated";
    };

export async function resolveStaffSessionDetailed(
  req: Request
): Promise<ResolvedStaffSessionResult> {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[STAFF_COOKIE_NAME];
  if (!rawToken) return { status: "unauthenticated" };

  const tokenHash = hashSessionToken(rawToken);
  const session = await prisma.staffSession.findUnique({
    where: { tokenHash },
    include: { staffAccount: true },
  });

  if (
    !session ||
    session.revokedAt !== null ||
    session.expiresAt.getTime() <= Date.now() ||
    !session.staffAccount.isActive ||
    !isValidAttractionId(session.staffAccount.assignedAttractionId)
  ) {
    return { status: "unauthenticated" };
  }

  const [policy, ticketing, lastInteractionMs] = await Promise.all([
    getParkShiftPolicySettings(),
    getParkTicketingSettings(),
    getStaffSessionLastInteraction(session.id, session.createdAt),
  ]);

  const now = new Date();
  const evalResult = evaluateStaffSessionShiftExpiry({
    sessionCreatedAt: session.createdAt,
    lastInteractionMs,
    now,
    policy,
    timeBasedTicketingEnabled: ticketing.timeBasedTicketingEnabled,
  });

  if (policy.autoClockOutEnabled && evalResult.expired) {
    const reasonLabel =
      evalResult.reason === "IDLE"
        ? `Tidak aktif selama ${policy.idleTimeoutMinutes} menit`
        : evalResult.reason === "PARK_CLOSE"
          ? `Jam tutup operasional (${evalResult.nextCutoffLabelWib || "park close"})`
          : `Batas akhir shift (${evalResult.nextCutoffLabelWib || "cutoff"})`;

    const revoked = await prisma.staffSession.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: now },
    });

    if (revoked.count === 1) {
      await prisma.workerActivityLog
        .create({
          data: {
            attractionId: session.staffAccount.assignedAttractionId,
            staffAccountId: session.staffAccount.id,
            category: "STAFF_AUTO_CLOCKOUT",
            referenceCode: evalResult.reason || "AUTO_OUT",
            summary: `${session.staffAccount.fullName} (${session.staffAccount.username}) otomatis shift-out — ${reasonLabel}`,
            statusBadge: "UNREAD",
            metadataJson: JSON.stringify({
              reason: evalResult.reason,
              cutoffLabel: evalResult.nextCutoffLabelWib,
              staffUsername: session.staffAccount.username,
              staffFullName: session.staffAccount.fullName,
            }),
          },
        })
        .catch(() => undefined);
    }
    await clearStaffSessionInteraction(session.id);
    return {
      status: "auto_clockout",
      reasonMessage: `Sesi Anda berakhir otomatis (${reasonLabel}). Super Admin telah menerima notifikasi shift-out.`,
    };
  }

  return {
    status: "ok",
    sessionId: session.id,
    sessionCreatedAt: session.createdAt,
    shiftWarning: {
      autoClockOutEnabled: policy.autoClockOutEnabled,
      secondsRemaining: evalResult.secondsRemaining,
      reason: evalResult.reason,
      ...(evalResult.nextCutoffLabelWib
        ? { nextCutoffLabelWib: evalResult.nextCutoffLabelWib }
        : {}),
    },
    staff: {
      id: session.staffAccount.id,
      username: session.staffAccount.username,
      email: session.staffAccount.email,
      fullName: session.staffAccount.fullName,
      employeeCode: session.staffAccount.employeeCode,
      assignedAttractionId: session.staffAccount.assignedAttractionId,
      avatarUrl: session.staffAccount.avatarUrl,
      mustChangePassword: Boolean(session.staffAccount.mustChangePassword),
    },
  };
}

export async function resolveStaffSessionFromRequest(
  req: Request
): Promise<{ staff: StaffProfilePublic; sessionId: string } | null> {
  const result = await resolveStaffSessionDetailed(req);
  if (result.status !== "ok") return null;
  return {
    sessionId: result.sessionId,
    staff: result.staff,
  };
}

/**
 * Enforces an authenticated Worker session (401 when unauthenticated or auto-clocked-out).
 */
export async function requireStaffAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const resolved = await resolveStaffSessionDetailed(req);
    if (resolved.status === "auto_clockout") {
      res.clearCookie(STAFF_COOKIE_NAME, { path: "/" });
      res.status(401).json({
        error: resolved.reasonMessage,
        code: "SHIFT_AUTO_CLOCKOUT",
      });
      return;
    }
    if (resolved.status !== "ok") {
      res.status(401).json({
        error: "Sesi petugas tidak valid atau telah berakhir. Silakan login kembali.",
      });
      return;
    }
    req.staff = resolved.staff;
    req.staffSessionId = resolved.sessionId;
    req.staffShiftWarning = resolved.shiftWarning;
    next();
  } catch (err) {
    console.error("requireStaffAuth failed:", err);
    res.status(500).json({ error: "Gagal memverifikasi sesi petugas." });
  }
}

/**
 * Enforces QR/POS capability (403 for Wall Climbing Free-Pass-only staff).
 */
export function requireQrCapableStaff(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.staff) {
    res.status(401).json({ error: "Autentikasi petugas diperlukan." });
    return;
  }
  if (!isQrCapableAttraction(req.staff.assignedAttractionId)) {
    res.status(403).json({
      error:
        "Akses ditolak: Wahana Wall Climbing menggunakan Free Pass visitor dan tidak mendukung pembuatan/edit QR struk POS.",
    });
    return;
  }
  next();
}
