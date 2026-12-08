import { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { StaffProfilePublic } from "../data/dbTypes.js";
import {
  hashSessionToken,
  isQrCapableAttraction,
  isValidAttractionId,
  parseCookies,
} from "../lib/workerRules.js";

export const STAFF_COOKIE_NAME = "sqp_staff_session";

export interface AuthenticatedRequest extends Request {
  staff?: StaffProfilePublic;
  staffSessionId?: string;
}

export async function resolveStaffSessionFromRequest(
  req: Request
): Promise<{ staff: StaffProfilePublic; sessionId: string } | null> {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[STAFF_COOKIE_NAME];
  if (!rawToken) return null;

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
    return null;
  }

  return {
    sessionId: session.id,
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

/**
 * Enforces an authenticated Worker session (401 when unauthenticated).
 */
export async function requireStaffAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const resolved = await resolveStaffSessionFromRequest(req);
    if (!resolved) {
      res.status(401).json({
        error: "Sesi petugas tidak valid atau telah berakhir. Silakan login kembali.",
      });
      return;
    }
    req.staff = resolved.staff;
    req.staffSessionId = resolved.sessionId;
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
